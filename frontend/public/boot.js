// Runs before first paint (loaded synchronously from index.html, same origin
// so it satisfies the CSP): apply the saved theme so the page and the
// loader never flash the wrong colours.
(function () {
  var root = document.documentElement;
  try {
    var t = localStorage.getItem("plumbline_theme");
    if (t === "light" || t === "dark") root.dataset.theme = t;
    else if (window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches) root.dataset.theme = "dark";
  } catch (e) { /* storage blocked */ }
})();
