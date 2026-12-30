// Paint a real frame while the editor module graph is still arriving.
// Blank, comic and local-engine launches skip this poster and the movie.
{
  const source = new URLSearchParams(location.search).get('source')
  if ((!source || source === 'ink' || source === 'prologue') && !/^#[0-9a-f]{48}$/.test(location.hash)) {
    document.querySelector('#monitor video').poster =
      source === 'prologue' ? './letter/cover.jpg' : './ink-cover.jpg'
    document.getElementById('coverNote').hidden = false
  }
}
