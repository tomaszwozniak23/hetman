export function countCompletedModules(modules, completedIds) {
  const validIds = new Set(modules.map((module) => module.id));
  return new Set(completedIds.filter((id) => validIds.has(id))).size;
}

export function quizPassed(score, total) {
  return Number.isInteger(score) && Number.isInteger(total)
    && total > 0 && score >= 0 && score <= total && score / total >= 0.7;
}
