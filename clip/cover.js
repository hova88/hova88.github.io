// Display the first frame before the editor module graph is ready.
// Comic, empty, and local-engine sessions never need a demo poster.
{
  const source = new URLSearchParams(location.search).get('source')
  if ([null, '', 'reading', 'ink', 'prologue'].includes(source) && !/^#[0-9a-f]{48}$/.test(location.hash)) {
    const note = document.getElementById('coverNote')
    const ink = source === 'ink' || source === 'prologue'
    const cover = source === 'prologue' ? './letter/cover.jpg' : './ink-cover.jpg'
    document.querySelector('#monitor video').poster = ink ? cover : './read-cover.jpg'
    if (ink) note.firstChild.textContent = '浪客行 · 预言 '
    note.hidden = false
  }
}
