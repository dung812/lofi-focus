/** Which tab of the Focus panel is showing; lets other parts (a task's "focus" button) jump to the timer. */
class FocusUi {
  tab = $state<'timer' | 'todo'>('timer');
}

export const focusUi = new FocusUi();
