// Adapted from PageQuizzer's MIT-licensed QuizEngine and shuffle utility.
// See THIRD-PARTY-NOTICES.txt for the original copyright and license.

function shuffle(values) {
  const result = [...values];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

class QuizEngine {
  state = 'idle';
  problems = [];
  currentIndex = 0;
  answers = [];

  start(problems) {
    if (!problems.length) return;
    this.problems = shuffle(problems).map(problem => ({ ...problem, options: shuffle(problem.options) }));
    this.currentIndex = 0;
    this.answers = [];
    this.state = 'practicing';
  }

  get currentProblem() {
    return this.problems[this.currentIndex] ?? null;
  }

  get score() {
    const correct = this.answers.filter(answer => answer.correct).length;
    const total = this.problems.length;
    return { correct, incorrect: this.answers.length - correct, skipped: total - this.answers.length, total,
      percentage: total ? Math.round(correct / total * 100) : 0 };
  }

  selectOption(index) {
    if (this.state !== 'practicing' || !this.currentProblem?.options[index]) return;
    const { id, options } = this.currentProblem;
    this.answers.push({ problemId: id, selectedIndex: index, correct: options[index].correct });
    this.state = 'answered';
  }

  next() {
    if (this.state !== 'answered') return;
    this.advance();
  }

  skip() {
    if (this.state !== 'practicing') return;
    this.advance();
  }

  advance() {
    this.currentIndex++;
    this.state = this.currentIndex >= this.problems.length ? 'complete' : 'practicing';
  }
}
