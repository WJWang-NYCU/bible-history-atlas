// The seven share pages keep their own static metadata and use the same reader.
(async () => {
  const link = document.querySelector('main a')
  try {
    const res = await fetch('./index.html', {cache:'no-cache'})
    if (!res.ok) return
    const reader = new DOMParser().parseFromString(await res.text(), 'text/html')
    const code = reader.body.querySelector('script')
    if (!code || !reader.querySelector('template') || !reader.querySelector('#page')) return
    const script = document.createElement('script')
    script.textContent = code.textContent
    code.remove()
    document.getElementById('intro').replaceWith(...reader.head.querySelectorAll('style'))
    document.body.replaceChildren(...reader.body.childNodes)
    document.body.append(script)
    if (!document.querySelector('#page article') && !location.hash) document.body.prepend(link)
  } catch {
    if (!link.isConnected) document.body.prepend(link)
  }
})()
