export const control = id => document.getElementById(id);
export const modal = control('match-dialog');
export const body = control('dialog-body');
export const submit = control('apply');
export const errorBox = control('form-error');
control('dismiss').onclick = () => modal.close();

export function node(tag, text = '', className = '') {
  const item = document.createElement(tag);
  item.textContent = text;
  item.className = className;
  return item;
}

export function openPanel(title, label, apply) {
  control('dialog-title').textContent = title;
  submit.textContent = label;
  submit.hidden = !label;
  submit.disabled = false;
  errorBox.textContent = '';
  body.replaceChildren();
  control('match-form').onsubmit = event => {
    event.preventDefault();
    try {
      apply?.();
      modal.close();
    } catch (error) {
      errorBox.textContent = error.message;
    }
  };
  if (!modal.open) modal.showModal();
  modal.scrollTop = 0;
}

export function field(title, input) {
  const label = node('label', title);
  label.append(input);
  return label;
}

export function input(value, description, type = 'text') {
  const item = node('input');
  item.type = type;
  item.value = value;
  item.setAttribute('aria-label', description);
  return item;
}

export function select(options, selected, title) {
  const list = node('select');
  list.setAttribute('aria-label', title);
  for (const [value, label] of options) list.add(new Option(label, value));
  list.value = selected;
  return list;
}

export function button(label, handler) {
  const item = node('button', label);
  item.type = 'button';
  item.onclick = handler;
  return item;
}

