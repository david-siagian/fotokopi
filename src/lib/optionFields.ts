/** Aktifkan dropdown dari menu terpilih, lalu sembunyikan grup yang bergantung pada pilihan lain. */
export function syncOptionFields(container: HTMLElement, active = true): void {
  const selects = [...container.querySelectorAll<HTMLSelectElement>("select")];
  for (const select of selects) {
    const wrapper = select.closest<HTMLElement>("[data-option-parent]");
    const parent = wrapper && selects.find((option) => option.id === wrapper.dataset.optionParent);
    const shown = !wrapper || parent?.value === wrapper.dataset.optionChoice;
    if (wrapper) wrapper.hidden = !shown;
    select.disabled = !active || !shown;
  }
}
