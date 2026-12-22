;(() => {
  function k(t, n, e) {
    let o = (e * Math.PI) / 180,
      r = []
    for (let i = 0; i < t; i++) {
      let s = o + (i * 2 * Math.PI) / t
      r.push([256 + n * Math.cos(s), 256 + n * Math.sin(s)])
    }
    return r
  }
  function H(t, n, e, o) {
    let r = o * Math.cos(Math.PI / n),
      i = (2 * Math.PI) / n,
      s = (e * Math.PI) / 180,
      c = (t - s) % i
    if (c < 0) c += i
    return r / Math.cos(c - i / 2)
  }
  var U = Array.from({ length: 90 }, (t, n) => (n * 2 * Math.PI) / 90)
  function N(t, n) {
    let e = -90 + (n ? 180 / t : 0)
    return U.map((o) => {
      let r = H(o, t, e, 165)
      return [256 + r * Math.cos(o), 256 + r * Math.sin(o)]
    })
  }
  function b(t, n) {
    let e = t.length,
      o = [0]
    for (let c = 0; c < e; c++) {
      let u = t[c],
        l = t[(c + 1) % e]
      o.push(o[c] + Math.hypot(l[0] - u[0], l[1] - u[1]))
    }
    let r = o[e],
      i = [],
      s = 0
    for (let c = 0; c < n; c++) {
      let u = (c / n) * r
      while (s < e - 1 && o[s + 1] < u) s++
      let l = o[s],
        f = o[s + 1] - l,
        I = f === 0 ? 0 : (u - l) / f,
        E = t[s],
        a = t[(s + 1) % e]
      i.push([E[0] + (a[0] - E[0]) * I, E[1] + (a[1] - E[1]) * I])
    }
    return i
  }
  function x(t, n, e = 16) {
    let o = t.length,
      r = []
    for (let i = 0; i < o; i++) {
      let s = t[i],
        c = t[(i + 1) % o],
        u = (s[0] + c[0]) / 2,
        l = (s[1] + c[1]) / 2,
        f = u + (256 - u) * n,
        I = l + (256 - l) * n
      for (let E = 0; E < e; E++) {
        let a = E / e,
          m = 1 - a
        r.push([m * m * s[0] + 2 * m * a * f + a * a * c[0], m * m * s[1] + 2 * m * a * I + a * a * c[1]])
      }
    }
    return r
  }
  function R(t, n, e) {
    let o = -90 + (n ? 180 / t : 0),
      r = k(t, e, o)
    return b(x(r, 0.8), 90)
  }
  function d(t) {
    return 165 * Math.cos(Math.PI / t)
  }
  function O(t) {
    return t.map((n, e) => `${e === 0 ? 'M' : 'L'}${n[0].toFixed(2)},${n[1].toFixed(2)}`).join('') + 'Z'
  }
  function y(t) {
    return t < 0.5 ? 16 * t ** 5 : 1 - (-2 * t + 2) ** 5 / 2
  }
  function A(t, n, e) {
    return t.map((o, r) => [o[0] + (n[r][0] - o[0]) * e, o[1] + (n[r][1] - o[1]) * e])
  }
  function X(t, n) {
    return t + Math.floor(Math.random() * (n - t + 1))
  }
  function p(t) {
    if (Math.random() < 0.7) return { sides: t, flip: !1 }
    return { sides: X(3, 9), flip: Math.random() < 0.5 }
  }
  function P() {
    return 2600 + Math.random() * 1200
  }
  function T(t, n) {
    return O(t) + O(n)
  }
  function L(t, { reducedMotion: n = !1 } = {}) {
    let e = { sides: 6, flip: !1 },
      o = { sides: 3, flip: !1 },
      r = N(e.sides, e.flip),
      i = R(o.sides, o.flip, d(e.sides)),
      s = !1,
      c = null
    t({ outerPts: r, innerPts: i, morphing: !1 })
    function u(f) {
      if (s || n) return
      c = setTimeout(l, f)
    }
    function l() {
      if (s) return
      let f = p(6),
        I = p(3),
        E = r,
        a = N(f.sides, f.flip),
        m = i,
        _ = R(I.sides, I.flip, d(f.sides)),
        D = performance.now()
      function h(g) {
        if (s) return
        let M = Math.min(1, (g - D) / 950),
          S = y(M),
          C = A(E, a, S),
          G = A(m, _, S)
        if ((t({ outerPts: C, innerPts: G, morphing: M < 1 }), M < 1)) requestAnimationFrame(h)
        else (e = f), (o = I), (r = a), (i = _), u(P())
      }
      requestAnimationFrame(h)
    }
    return (
      u(P()),
      {
        stop() {
          ;(s = !0), clearTimeout(c)
        },
        points() {
          return { outerPts: r, innerPts: i }
        },
      }
    )
  }
  globalThis.__zodMark = { runMarkLoop: L, markPathD: T }
})()
