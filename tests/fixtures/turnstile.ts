// Turnstile factice pour `npm run dev:mock` et les tests de bout en bout : aucun appel à
// Cloudflare, un jeton fictif rendu après un court délai, comme le vrai widget invisible.
// `window.__turnstileFail = true` simule un échec de vérification (maquette 05b).

export const FAKE_TURNSTILE_TOKEN = 'XXXX.DUMMY.TOKEN.XXXX'

export const FAKE_TURNSTILE_SCRIPT = `
window.turnstile = {
  render: function (container, options) {
    window.__turnstileOptions = options
    return 'widget-factice'
  },
  execute: function () {
    setTimeout(function () {
      var o = window.__turnstileOptions
      if (window.__turnstileFail) o['error-callback']()
      else o.callback(${JSON.stringify(FAKE_TURNSTILE_TOKEN)})
    }, 50)
  },
  reset: function () {},
  remove: function () {},
}
`
