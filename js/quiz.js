// 오늘의 퀴즈 (하루 1문제, 홈 화면용)
// 하루씩 번갈아 나와요: 관리자 페이지에서 직접 쓴 퀴즈 ↔ 모은 카드(제목·설명·분류)로 자동으로 만든 퀴즈.
// 직접 쓴 퀴즈가 없으면 카드 퀴즈만, 카드로 만들 수 없으면 직접 쓴 퀴즈만 나와요.
// 그날 처음 연 사람이 고른 문제를 state/shared.dailyQuiz 에 통째로 저장하니까 두 계정이 같은 문제를 봐요.
// 읽기: 홈을 열 때 state/shared 1번 (카드는 홈이 이미 받아 둔 목록을 써요).
//       직접 쓴 퀴즈 차례인 날에만 처음 한 번 quizzes 를 읽어요 (활성 퀴즈 수만큼).
// 쓰기: 하루 1번 출제 + 답 1번.
import { db } from './firebase.js';
import { collection, doc, getDoc, getDocs, query, where, runTransaction } from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js';
import { isSecretRarity } from './card.js';
import { isShapeshifter } from './morph.js';

const RECENT_MAX = 30; // 최근에 나온 카드는 이만큼 쉬었다가 다시 나와요

/**
 * 오늘 날짜 (KST YYYY-MM-DD)
 */
function getTodayKST() {
  const now = new Date();
  const kstDate = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  return kstDate.toISOString().split('T')[0];
}

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// 받침에 따라 은/는, 이/가 (한글이 아니면 둘 다 적어요)
function josa(word, withBatchim, without) {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  if (code < 0 || code > 11171) return `'${word}'${withBatchim}(${without})`;
  return `'${word}'${code % 28 ? withBatchim : without}`;
}

// 정답 + 오답 보기를 섞어서 { choices, answerIndex } 로
function makeChoices(answer, wrongs) {
  const choices = shuffle([answer, ...shuffle(wrongs).slice(0, 3)]);
  return { choices, answerIndex: choices.indexOf(answer) };
}

// ----- 문제 유형 (만들 수 없으면 null) -----

// 1) 이 설명은 어떤 카드일까?
function descQuiz(card, cards) {
  const desc = (card.description || '').trim();
  if (!desc || desc.includes(card.title)) return null; // 설명에 제목이 있으면 너무 쉬워요
  const wrongs = [...new Set(cards.map((c) => c.title))].filter((t) => t !== card.title);
  if (wrongs.length < 2) return null;
  return {
    question: '이 설명은 어떤 추억 카드일까?',
    quote: desc,
    ...makeChoices(card.title, wrongs),
    explanation: `정답은 '${card.title}' 카드예요`,
  };
}

// 2) 이 추억은 어떤 분류일까? (추억 날짜는 정확하지 않을 수 있어서 날짜 문제는 안 내요)
function categoryQuiz(card, cards) {
  const answer = (card.category || '').trim();
  if (!answer) return null;
  const wrongs = [...new Set(cards.map((c) => (c.category || '').trim()).filter(Boolean))].filter((x) => x !== answer);
  if (wrongs.length < 1) return null;
  return {
    question: `${josa(card.title, '은', '는')} 어떤 분류의 추억일까?`,
    ...makeChoices(answer, wrongs),
    explanation: `${josa(card.title, '은', '는')} '${answer}' 추억이에요 💕`,
  };
}

const MAKERS = [descQuiz, categoryQuiz];

// 퀴즈에 쓸 카드: 우리가 이미 모은 카드만 (안 모은 카드·히든·ERROR·변신 카드는 스포일러라 빼요)
function quizCards(allCards) {
  return allCards.filter(
    (c) => c.isOwned && c.title && !isSecretRarity(c.rarity) && !isShapeshifter(c)
  );
}

/**
 * 카드로 퀴즈 한 문제 만들기 (최근에 나온 카드는 피해서)
 * @returns {object|null}
 */
export function makeCardQuiz(allCards, recentIds = []) {
  const cards = quizCards(allCards);
  const fresh = cards.filter((c) => !recentIds.includes(c.id));
  for (const pool of [fresh, cards]) {
    for (const card of shuffle(pool)) {
      for (const make of shuffle(MAKERS)) {
        const quiz = make(card, cards);
        if (quiz) return { ...quiz, cardId: card.id };
      }
    }
  }
  return null;
}

// 직접 쓴 퀴즈 중 아직 안 나온 것 하나 (다 나왔으면 처음부터 다시)
async function pickManualQuiz(usedQuizIds) {
  const snapshot = await getDocs(query(collection(db, 'quizzes'), where('active', '==', true)));
  const quizzes = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
  if (quizzes.length === 0) return null;
  const available = quizzes.filter((q) => !usedQuizIds.includes(q.id));
  const pool = available.length > 0 ? available : quizzes;
  const q = pick(pool);
  return {
    quiz: { question: q.question, choices: q.choices, answerIndex: q.answerIndex, explanation: q.explanation || '', quizId: q.id },
    usedQuizIds: available.length > 0 ? [...usedQuizIds, q.id] : [q.id],
  };
}

/**
 * 오늘의 퀴즈 배정 또는 기존 퀴즈 반환 (트랜잭션)
 * state/shared 의 dailyQuiz = { date, question, quote?, choices, answerIndex, explanation, cardId|quizId, answered, selected }
 * @param {object[]} allCards - getCollectionData() 결과 (isOwned 포함)
 * @returns {{ noQuizzes?: boolean, quiz?: object, answered?: boolean, selected?: number|null }}
 */
export async function assignOrGetDailyQuiz(allCards) {
  const stateRef = doc(db, 'state', 'shared');
  const today = getTodayKST();

  try {
    return await runTransaction(db, async (transaction) => {
      const stateDoc = await transaction.get(stateRef);
      if (!stateDoc.exists()) {
        throw new Error('게임 상태를 초기화해주세요.');
      }

      const state = stateDoc.data();
      const daily = state.dailyQuiz || {};

      // 오늘 퀴즈가 이미 배정됨
      if (daily.date === today && Array.isArray(daily.choices)) {
        return { quiz: daily, answered: daily.answered || false, selected: daily.selected ?? null };
      }
      // 예전 방식(quizzes 컬렉션)으로 오늘 이미 배정된 문제는 그대로 보여줘요 (바꾼 첫날만)
      if (daily.date === today && daily.quizId) {
        const legacy = await getDoc(doc(db, 'quizzes', daily.quizId));
        if (legacy.exists()) {
          return { quiz: legacy.data(), answered: daily.answered || false, selected: daily.selected ?? null };
        }
      }

      // 어제가 카드 퀴즈였으면 오늘은 직접 쓴 퀴즈 차례 (없으면 카드 퀴즈)
      const recentIds = state.quizRecentCardIds || [];
      const manualTurn = !!daily.cardId;
      const updates = {};
      let quiz = null;
      if (manualTurn) {
        const manual = await pickManualQuiz(state.usedQuizIds || []);
        if (manual) { quiz = manual.quiz; updates.usedQuizIds = manual.usedQuizIds; }
      }
      if (!quiz) {
        quiz = makeCardQuiz(allCards, recentIds);
        if (quiz) updates.quizRecentCardIds = [...recentIds.filter((id) => id !== quiz.cardId), quiz.cardId].slice(-RECENT_MAX);
      }
      if (!quiz && !manualTurn) {
        const manual = await pickManualQuiz(state.usedQuizIds || []);
        if (manual) { quiz = manual.quiz; updates.usedQuizIds = manual.usedQuizIds; }
      }
      if (!quiz) return { noQuizzes: true };

      const newDaily = { ...quiz, date: today, answered: false, selected: null };
      transaction.update(stateRef, { dailyQuiz: newDaily, ...updates });

      return { quiz: newDaily, answered: false, selected: null };
    });
  } catch (error) {
    console.error('퀴즈 배정 실패:', error);
    throw error;
  }
}

/**
 * 오늘의 퀴즈 답 제출 (하루 한 번)
 * @param {number} selectedIndex - 고른 보기 번호(0부터)
 */
export async function submitQuizAnswer(selectedIndex) {
  const stateRef = doc(db, 'state', 'shared');

  try {
    await runTransaction(db, async (transaction) => {
      const stateDoc = await transaction.get(stateRef);
      if (!stateDoc.exists()) {
        throw new Error('게임 상태를 초기화해주세요.');
      }

      const daily = stateDoc.data().dailyQuiz || {};
      if (!Array.isArray(daily.choices) && !daily.quizId) throw new Error('퀴즈가 배정되지 않았습니다.');
      if (daily.answered) throw new Error('이미 답을 제출했습니다.');

      // 정답 여부 확인 (도전과제용 누적 횟수에 쓰여요)
      let answerIndex = daily.answerIndex;
      if (!Array.isArray(daily.choices)) {
        // 예전 방식 문제 (바꾼 첫날만)
        const quizDoc = await transaction.get(doc(db, 'quizzes', daily.quizId));
        answerIndex = quizDoc.exists() ? quizDoc.data().answerIndex : -1;
      }
      const isCorrect = answerIndex === selectedIndex;
      const stats = stateDoc.data().stats || {};

      transaction.update(stateRef, {
        dailyQuiz: { ...daily, answered: true, selected: selectedIndex },
        stats: {
          ...stats,
          quizAnswered: (stats.quizAnswered || 0) + 1,
          quizCorrect: (stats.quizCorrect || 0) + (isCorrect ? 1 : 0),
        },
      });
    });
  } catch (error) {
    console.error('퀴즈 제출 실패:', error);
    throw error;
  }
}
