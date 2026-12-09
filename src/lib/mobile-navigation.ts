export function getMobileFocusTargetIndex(
  shiftKey: boolean,
  currentIndex: number,
  focusableCount: number,
): number | null {
  if (focusableCount === 0) return null;
  if (shiftKey && currentIndex <= 0) return focusableCount - 1;
  if (
    !shiftKey &&
    (currentIndex < 0 || currentIndex >= focusableCount - 1)
  ) {
    return 0;
  }
  return null;
}
