export function node(tag, cls = '', text = '') {
  const el = document.createElement(tag)
  el.className = cls
  el.textContent = text
  return el
}
export function button(text, title, fn) {
  const el = node('button', '', text)
  el.title = title
  el.setAttribute('aria-label', title)
  el.onclick = fn
  return el
}
