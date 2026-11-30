// 관리자 페이지 로직
import { db } from './firebase.js';
import {
  collection,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  getDocs,
  query,
  where,
  orderBy,
  limit,
  Timestamp,
} from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js';
import { RARITY, HIDDEN_DEX_BASE } from './card.js';
import { initState, getTickets, addTickets } from './state.js';
import { bumpCardsVersion } from './cards-store.js';

// ========== 카드 관리 ==========

// 카드가 많고 사진이 카드 안에 들어 있어서, 목록을 받을 때마다 읽기와 용량이 많이 들어요.
// 그래서 관리자 페이지는 카드를 등급별로 필요할 때만 받아요 (등급 칩을 누르면 그 등급만).
//  - 한 번 받은 등급은 페이지를 열어 둔 동안 다시 받지 않아요.
//  - 추가·수정·숨김·삭제는 받아 둔 목록에도 똑같이 반영해요.
//  - 이 목록은 메모리에만 있어요. 새로고침하면 서버에서 새로 받고, 다른 페이지와는 상관없어요.
const cardsMemo = {
  byId: new Map(),          // 지금까지 받은 카드 (id → 카드)
  loaded: new Set(),        // 통째로 받아 둔 등급
  all: false,               // 전체를 받았는지
  pending: new Map(),       // 받는 중인 요청 (같은 걸 두 번 받지 않게)
};

const sortByDex = (list) => list.sort((a, b) => a.dexNo - b.dexNo);
const mergeDocs = (snapshot) => snapshot.docs.forEach((d) => cardsMemo.byId.set(d.id, { id: d.id, ...d.data() }));

function fetchOnce(key, run) {
  if (!cardsMemo.pending.has(key)) {
    const promise = run().finally(() => cardsMemo.pending.delete(key));
    cardsMemo.pending.set(key, promise);
  }
  return cardsMemo.pending.get(key);
}

/** 지금까지 받아 둔 카드 (번호순, 서버에는 묻지 않아요) */
export function getLoadedCards() {
  return sortByDex([...cardsMemo.byId.values()].map((c) => ({ ...c })));
}

/** 한 등급의 카드를 받아서 번호순으로 돌려줘요 (이미 받았으면 서버에 묻지 않아요) */
export async function getCardsForRarity(rarity) {
  try {
    if (!cardsMemo.all && !cardsMemo.loaded.has(rarity)) {
      await fetchOnce('r:' + rarity, async () => {
        mergeDocs(await getDocs(query(collection(db, 'cards'), where('rarity', '==', rarity))));
        cardsMemo.loaded.add(rarity);
      });
    }
    return sortByDex([...cardsMemo.byId.values()].filter((c) => c.rarity === rarity).map((c) => ({ ...c })));
  } catch (error) {
    console.error('카드 조회 실패:', error);
    throw error;
  }
}

/**
 * 모든 카드 조회 (번호순) - 전체를 한 번에 받아요
 */
export async function getAllCards() {
  try {
    if (!cardsMemo.all) {
      await fetchOnce('all', async () => {
        mergeDocs(await getDocs(collection(db, 'cards')));
        cardsMemo.all = true;
      });
    }
    return getLoadedCards();
  } catch (error) {
    console.error('카드 조회 실패:', error);
    throw error;
  }
}

/** 도감번호로 카드 한 장 찾기 (받아 둔 게 있으면 그걸, 없으면 그 한 장만 서버에서) */
export async function getCardByDexNo(dexNo) {
  const no = parseInt(dexNo);
  const have = [...cardsMemo.byId.values()].find((c) => c.dexNo === no);
  if (have) return { ...have };
  const snapshot = await getDocs(query(collection(db, 'cards'), where('dexNo', '==', no), limit(1)));
  if (snapshot.empty) return null;
  mergeDocs(snapshot);
  return { id: snapshot.docs[0].id, ...snapshot.docs[0].data() };
}

/**
 * 도감번호 중복 확인
 */
export async function isDexNoDuplicate(dexNo, excludeId = null) {
  try {
    const no = parseInt(dexNo);
    if (cardsMemo.all) {
      return [...cardsMemo.byId.values()].some((c) => c.dexNo === no && c.id !== excludeId);
    }
    const snapshot = await getDocs(query(collection(db, 'cards'), where('dexNo', '==', no)));
    if (snapshot.empty) return false;
    if (excludeId) {
      return !snapshot.docs.some((doc) => doc.id === excludeId);
    }
    return true;
  } catch (error) {
    console.error('도감번호 중복 확인 실패:', error);
    throw error;
  }
}

/**
 * 다음 도감번호 제안 (가장 큰 번호 카드 한 장만 읽어요)
 */
export async function getNextDexNo() {
  try {
    const snapshot = await getDocs(query(collection(db, 'cards'), where('dexNo', '<=', HIDDEN_DEX_BASE), orderBy('dexNo', 'desc'), limit(1)));
    return snapshot.empty ? 1 : snapshot.docs[0].data().dexNo + 1;
  } catch (error) {
    console.error('다음 번호 제안 실패:', error);
    return 1;
  }
}

/**
 * 다음 히든 번호 제안 (1 → S01)
 */
export async function getNextHiddenNo() {
  try {
    const snapshot = await getDocs(query(collection(db, 'cards'), where('dexNo', '>', HIDDEN_DEX_BASE), orderBy('dexNo', 'desc'), limit(1)));
    return snapshot.empty ? 1 : snapshot.docs[0].data().dexNo - HIDDEN_DEX_BASE + 1;
  } catch (error) {
    console.error('다음 히든 번호 제안 실패:', error);
    return 1;
  }
}

// 받아 둔 목록 안의 카드 한 장에 방금 저장한 값을 똑같이 반영해요
function patchCachedCard(cardId, fields) {
  const card = cardsMemo.byId.get(cardId);
  if (card) Object.assign(card, fields);
}

/**
 * 카드 추가
 */
export async function addCard(cardData) {
  try {
    // 도감번호 중복 확인
    if (await isDexNoDuplicate(cardData.dexNo)) {
      throw new Error(`도감번호 ${cardData.dexNo}은 이미 존재합니다.`);
    }

    const newCard = {
      ...cardData,
      dexNo: parseInt(cardData.dexNo),
      active: true,
      createdAt: Timestamp.now(),
    };

    const docRef = await addDoc(collection(db, 'cards'), newCard);
    cardsMemo.byId.set(docRef.id, { id: docRef.id, ...newCard });
    await bumpCardsVersion();
    return { id: docRef.id, ...newCard };
  } catch (error) {
    console.error('카드 추가 실패:', error);
    throw error;
  }
}

/**
 * 카드 수정
 */
export async function updateCard(cardId, updates) {
  try {
    // dexNo 변경 시 중복 확인
    if (updates.dexNo !== undefined) {
      if (await isDexNoDuplicate(updates.dexNo, cardId)) {
        throw new Error(`도감번호 ${updates.dexNo}은 이미 존재합니다.`);
      }
      updates.dexNo = parseInt(updates.dexNo);
    }

    await updateDoc(doc(db, 'cards', cardId), updates);
    patchCachedCard(cardId, updates);
    await bumpCardsVersion();
  } catch (error) {
    console.error('카드 수정 실패:', error);
    throw error;
  }
}

/**
 * 카드 활성/비활성 토글
 */
export async function toggleCardActive(cardId, currentActive) {
  try {
    await updateDoc(doc(db, 'cards', cardId), { active: !currentActive });
    patchCachedCard(cardId, { active: !currentActive });
    await bumpCardsVersion();
  } catch (error) {
    console.error('카드 상태 변경 실패:', error);
    throw error;
  }
}

/**
 * 카드 삭제
 */
export async function deleteCard(cardId) {
  try {
    await deleteDoc(doc(db, 'cards', cardId));
    cardsMemo.byId.delete(cardId);
    await bumpCardsVersion();
  } catch (error) {
    console.error('카드 삭제 실패:', error);
    throw error;
  }
}

// ========== 사진 처리 ==========

/**
 * 이미지를 변환 (긴 변 640px 이하, 최대 400KB)
 * - WebP를 지원하면 WebP, 지원하지 않으면(아이폰 Safari) JPEG로 저장
 * - 용량이 크면 품질을 낮추고, 그래도 크면 해상도를 조금씩 줄임
 * @param {File} file - 선택한 이미지 파일
 * @returns {Promise<{base64: string, size: number}>}
 */
export async function convertImageToWebP(file) {
  const MAX_SIZE = 400 * 1024;    // 최종 제한
  const TARGET_SIZE = 380 * 1024; // 목표 (여유분)
  const MAX_DIMENSION = 640;

  const image = await loadImage(file);
  let { width, height } = calculateSize(image.naturalWidth, image.naturalHeight, MAX_DIMENSION);

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas를 사용할 수 없습니다.');

  function draw() {
    canvas.width = width;
    canvas.height = height;
    ctx.fillStyle = '#fff'; // JPEG로 저장될 때 투명 부분이 검게 나오는 것 방지
    ctx.fillRect(0, 0, width, height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, 0, 0, width, height);
  }

  draw();

  // 품질을 낮춰가며 목표 용량에 맞추기
  let quality = 0.85;
  let blob = await canvasToBlob(canvas, quality);
  while (blob.size > TARGET_SIZE && quality > 0.4) {
    quality -= 0.1;
    blob = await canvasToBlob(canvas, quality);
  }

  // 그래도 크면 해상도를 조금씩 줄이기
  while (blob.size > MAX_SIZE && width > 200 && height > 200) {
    width = Math.round(width * 0.9);
    height = Math.round(height * 0.9);
    draw();
    blob = await canvasToBlob(canvas, 0.6);
  }

  if (blob.size > MAX_SIZE) {
    throw new Error('사진을 400KB 이하로 압축하지 못했습니다.');
  }

  const base64 = await blobToBase64(blob);
  return { base64, size: blob.size };
}

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('이미지를 읽을 수 없습니다.'));
    };
    img.src = url;
  });
}

function calculateSize(width, height, maxSize) {
  const longSide = Math.max(width, height);
  if (longSide <= maxSize) return { width, height };
  const scale = maxSize / longSide;
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

// WebP를 지원하지 않는 브라우저(아이폰 Safari)에서는 PNG로 저장되므로 JPEG로 다시 시도
function canvasToBlob(canvas, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) return reject(new Error('이미지 변환에 실패했습니다.'));
      if (blob.type === 'image/webp') return resolve(blob);

      canvas.toBlob((jpeg) => {
        if (!jpeg) return reject(new Error('이미지 변환에 실패했습니다.'));
        resolve(jpeg);
      }, 'image/jpeg', quality);
    }, 'image/webp', quality);
  });
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('이미지 데이터를 읽을 수 없습니다.'));
    reader.readAsDataURL(blob);
  });
}

// ========== 미션 관리 ==========

/**
 * 모든 미션 조회
 */
export async function getAllMissions() {
  try {
    const snapshot = await getDocs(collection(db, 'missions'));
    return snapshot.docs
      .map((doc) => ({ id: doc.id, ...doc.data() }))
      .sort((a, b) => (a.createdAt?.toDate?.() || 0) - (b.createdAt?.toDate?.() || 0));
  } catch (error) {
    console.error('미션 조회 실패:', error);
    throw error;
  }
}

/**
 * 미션 추가
 */
export async function addMission(text) {
  try {
    const docRef = await addDoc(collection(db, 'missions'), {
      text: text.trim(),
      active: true,
      createdAt: Timestamp.now(),
    });
    return { id: docRef.id, text, active: true, createdAt: Timestamp.now() };
  } catch (error) {
    console.error('미션 추가 실패:', error);
    throw error;
  }
}

/**
 * 미션 수정
 */
export async function updateMission(missionId, updates) {
  try {
    if (updates.text !== undefined) {
      updates.text = updates.text.trim();
    }
    await updateDoc(doc(db, 'missions', missionId), updates);
  } catch (error) {
    console.error('미션 수정 실패:', error);
    throw error;
  }
}

/**
 * 미션 활성/비활성 토글
 */
export async function toggleMissionActive(missionId, currentActive) {
  try {
    await updateDoc(doc(db, 'missions', missionId), { active: !currentActive });
  } catch (error) {
    console.error('미션 상태 변경 실패:', error);
    throw error;
  }
}

/**
 * 미션 삭제
 */
export async function deleteMission(missionId) {
  try {
    await deleteDoc(doc(db, 'missions', missionId));
  } catch (error) {
    console.error('미션 삭제 실패:', error);
    throw error;
  }
}

// ========== 퀴즈 관리 ==========

/**
 * 모든 퀴즈 조회 (등록순)
 */
export async function getAllQuizzes() {
  try {
    const snapshot = await getDocs(collection(db, 'quizzes'));
    return snapshot.docs
      .map((doc) => ({ id: doc.id, ...doc.data() }))
      .sort((a, b) => (a.createdAt?.toMillis?.() || 0) - (b.createdAt?.toMillis?.() || 0));
  } catch (error) {
    console.error('퀴즈 조회 실패:', error);
    throw error;
  }
}

/**
 * 퀴즈 추가
 * @param {{question: string, choices: string[], answerIndex: number, explanation?: string}} data
 */
export async function addQuiz(data) {
  try {
    const choices = data.choices.map((c) => c.trim()).filter((c) => c);
    if (!data.question.trim()) throw new Error('질문을 입력하세요.');
    if (choices.length < 2) throw new Error('보기는 2개 이상 입력하세요.');
    if (data.answerIndex < 0 || data.answerIndex >= choices.length) {
      throw new Error('정답 번호가 보기 범위를 벗어났습니다.');
    }

    const newQuiz = {
      question: data.question.trim(),
      choices,
      answerIndex: data.answerIndex,
      explanation: (data.explanation || '').trim(),
      active: true,
      createdAt: Timestamp.now(),
    };
    const docRef = await addDoc(collection(db, 'quizzes'), newQuiz);
    return { id: docRef.id, ...newQuiz };
  } catch (error) {
    console.error('퀴즈 추가 실패:', error);
    throw error;
  }
}

/**
 * 퀴즈 활성/비활성 토글
 */
export async function toggleQuizActive(quizId, currentActive) {
  try {
    await updateDoc(doc(db, 'quizzes', quizId), { active: !currentActive });
  } catch (error) {
    console.error('퀴즈 상태 변경 실패:', error);
    throw error;
  }
}

/**
 * 퀴즈 삭제
 */
export async function deleteQuiz(quizId) {
  try {
    await deleteDoc(doc(db, 'quizzes', quizId));
  } catch (error) {
    console.error('퀴즈 삭제 실패:', error);
    throw error;
  }
}
