export type SelectionButton = {
  id: string,
  /** an Icon name (tgico), drawn by the same ButtonIcon the native buttons use */
  icon: string,
  label: string,
  onClick: (e: MouseEvent) => void
};

const buttons = new Set<SelectionButton>();

export function addSelectionButton(button: SelectionButton): () => void {
  buttons.add(button);
  return () => buttons.delete(button);
}

export function getSelectionButtons(): SelectionButton[] {
  return [...buttons];
}
