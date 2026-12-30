;(() => {
  var jk = Object.create
  var { getPrototypeOf: Fk, defineProperty: Mi, getOwnPropertyNames: Hk } = Object
  var hl = Object.prototype.hasOwnProperty
  function qk(e) {
    return this[e]
  }
  var $k,
    Uk,
    Zr = (e, t, n) => {
      var r = e != null && typeof e === "object"
      if (r) {
        var o = t ? ($k ??= new WeakMap()) : (Uk ??= new WeakMap()),
          i = o.get(e)
        if (i) return i
      }
      n = e != null ? jk(Fk(e)) : {}
      let a =
        t || !e || !e.__esModule || !hl.call(e, "default")
          ? Mi(n, "default", { value: e, enumerable: !0 })
          : n
      if ((e && typeof e === "object") || typeof e === "function") {
        for (let l of Hk(e)) if (!hl.call(a, l)) Mi(a, l, { get: qk.bind(e, l), enumerable: !0 })
      }
      if (r) o.set(e, a)
      return a
    }
  var Gn = (e, t) => () => (t || e((t = { exports: {} }).exports, t), t.exports)
  var Ot = (e, t) => {
    for (var n in t) Mi(e, n, { get: t[n], enumerable: !0, configurable: !0 })
  }
  var ay = Gn(function (fu, du) {
    ;(function (e, t) {
      typeof fu === "object" && typeof du < "u"
        ? (du.exports = t())
        : typeof define === "function" && define.amd
          ? define(t)
          : ((e = typeof globalThis < "u" ? globalThis : e || self), (e.resolveURI = t()))
    })(fu, function () {
      "use strict"
      let e = /^[\w+.-]+:\/\//,
        t = /^([\w+.-]+:)\/\/([^@/#?]*@)?([^:/#?]*)(:\d+)?(\/[^#?]*)?(\?[^#]*)?(#.*)?/,
        n = /^file:(?:\/\/((?![a-z]:)[^/#?]*)?)?(\/?[^#?]*)(\?[^#]*)?(#.*)?/i
      function r(R) {
        return e.test(R)
      }
      function o(R) {
        return R.startsWith("//")
      }
      function i(R) {
        return R.startsWith("/")
      }
      function a(R) {
        return R.startsWith("file:")
      }
      function l(R) {
        return /^[.?#]/.test(R)
      }
      function c(R) {
        let T = t.exec(R)
        return f(T[1], T[2] || "", T[3], T[4] || "", T[5] || "/", T[6] || "", T[7] || "")
      }
      function p(R) {
        let T = n.exec(R),
          I = T[2]
        return f("file:", "", T[1] || "", "", i(I) ? I : "/" + I, T[3] || "", T[4] || "")
      }
      function f(R, T, I, H, W, q, ee) {
        return { scheme: R, user: T, host: I, port: H, path: W, query: q, hash: ee, type: 7 }
      }
      function h(R) {
        if (o(R)) {
          let I = c("http:" + R)
          return ((I.scheme = ""), (I.type = 6), I)
        }
        if (i(R)) {
          let I = c("http://foo.com" + R)
          return ((I.scheme = ""), (I.host = ""), (I.type = 5), I)
        }
        if (a(R)) return p(R)
        if (r(R)) return c(R)
        let T = c("http://foo.com/" + R)
        return (
          (T.scheme = ""),
          (T.host = ""),
          (T.type = R ? (R.startsWith("?") ? 3 : R.startsWith("#") ? 2 : 4) : 1),
          T
        )
      }
      function y(R) {
        if (R.endsWith("/..")) return R
        let T = R.lastIndexOf("/")
        return R.slice(0, T + 1)
      }
      function g(R, T) {
        if ((x(T, T.type), R.path === "/")) R.path = T.path
        else R.path = y(T.path) + R.path
      }
      function x(R, T) {
        let I = T <= 4,
          H = R.path.split("/"),
          W = 1,
          q = 0,
          ee = !1
        for (let ie = 1; ie < H.length; ie++) {
          let _e = H[ie]
          if (!_e) {
            ee = !0
            continue
          }
          if (((ee = !1), _e === ".")) continue
          if (_e === "..") {
            if (q) ((ee = !0), q--, W--)
            else if (I) H[W++] = _e
            continue
          }
          ;((H[W++] = _e), q++)
        }
        let K = ""
        for (let ie = 1; ie < W; ie++) K += "/" + H[ie]
        if (!K || (ee && !K.endsWith("/.."))) K += "/"
        R.path = K
      }
      function w(R, T) {
        if (!R && !T) return ""
        let I = h(R),
          H = I.type
        if (T && H !== 7) {
          let q = h(T),
            ee = q.type
          switch (H) {
            case 1:
              I.hash = q.hash
            case 2:
              I.query = q.query
            case 3:
            case 4:
              g(I, q)
            case 5:
              ;((I.user = q.user), (I.host = q.host), (I.port = q.port))
            case 6:
              I.scheme = q.scheme
          }
          if (ee > H) H = ee
        }
        x(I, H)
        let W = I.query + I.hash
        switch (H) {
          case 2:
          case 3:
            return W
          case 4: {
            let q = I.path.slice(1)
            if (!q) return W || "."
            if (l(T || R) && !l(q)) return "./" + q + W
            return q + W
          }
          case 5:
            return I.path + W
          default:
            return I.scheme + "//" + I.user + I.host + I.port + I.path + W
        }
      }
      return w
    })
  })
  var Zs = Gn(function (rt) {
    "use strict"
    var Rv =
      (rt && rt.__extends) ||
      (function () {
        var e = function (t, n) {
          return (
            (e =
              Object.setPrototypeOf ||
              ({ __proto__: [] } instanceof Array &&
                function (r, o) {
                  r.__proto__ = o
                }) ||
              function (r, o) {
                for (var i in o) if (o.hasOwnProperty(i)) r[i] = o[i]
              }),
            e(t, n)
          )
        }
        return function (t, n) {
          e(t, n)
          function r() {
            this.constructor = t
          }
          t.prototype = n === null ? Object.create(n) : ((r.prototype = n.prototype), new r())
        }
      })()
    Object.defineProperty(rt, "__esModule", { value: !0 })
    rt.DetailContext = rt.NoopContext = rt.VError = void 0
    var gy = (function (e) {
      Rv(t, e)
      function t(n, r) {
        var o = e.call(this, r) || this
        return ((o.path = n), Object.setPrototypeOf(o, t.prototype), o)
      }
      return t
    })(Error)
    rt.VError = gy
    var Sv = (function () {
      function e() {}
      return (
        (e.prototype.fail = function (t, n, r) {
          return !1
        }),
        (e.prototype.unionResolver = function () {
          return this
        }),
        (e.prototype.createContext = function () {
          return this
        }),
        (e.prototype.resolveUnion = function (t) {}),
        e
      )
    })()
    rt.NoopContext = Sv
    var ky = (function () {
      function e() {
        ;((this._propNames = [""]), (this._messages = [null]), (this._score = 0))
      }
      return (
        (e.prototype.fail = function (t, n, r) {
          return (this._propNames.push(t), this._messages.push(n), (this._score += r), !1)
        }),
        (e.prototype.unionResolver = function () {
          return new _v()
        }),
        (e.prototype.resolveUnion = function (t) {
          var n,
            r,
            o = t,
            i = null
          for (var a = 0, l = o.contexts; a < l.length; a++) {
            var c = l[a]
            if (!i || c._score >= i._score) i = c
          }
          if (i && i._score > 0)
            ((n = this._propNames).push.apply(n, i._propNames),
              (r = this._messages).push.apply(r, i._messages))
        }),
        (e.prototype.getError = function (t) {
          var n = []
          for (var r = this._propNames.length - 1; r >= 0; r--) {
            var o = this._propNames[r]
            t += typeof o === "number" ? "[" + o + "]" : o ? "." + o : ""
            var i = this._messages[r]
            if (i) n.push(t + " " + i)
          }
          return new gy(t, n.join("; "))
        }),
        (e.prototype.getErrorDetail = function (t) {
          var n = []
          for (var r = this._propNames.length - 1; r >= 0; r--) {
            var o = this._propNames[r]
            t += typeof o === "number" ? "[" + o + "]" : o ? "." + o : ""
            var i = this._messages[r]
            if (i) n.push({ path: t, message: i })
          }
          var a = null
          for (var r = n.length - 1; r >= 0; r--) {
            if (a) n[r].nested = [a]
            a = n[r]
          }
          return a
        }),
        e
      )
    })()
    rt.DetailContext = ky
    var _v = (function () {
      function e() {
        this.contexts = []
      }
      return (
        (e.prototype.createContext = function () {
          var t = new ky()
          return (this.contexts.push(t), t)
        }),
        e
      )
    })()
  })
  var Su = Gn(function (B) {
    "use strict"
    var De =
      (B && B.__extends) ||
      (function () {
        var e = function (t, n) {
          return (
            (e =
              Object.setPrototypeOf ||
              ({ __proto__: [] } instanceof Array &&
                function (r, o) {
                  r.__proto__ = o
                }) ||
              function (r, o) {
                for (var i in o) if (o.hasOwnProperty(i)) r[i] = o[i]
              }),
            e(t, n)
          )
        }
        return function (t, n) {
          e(t, n)
          function r() {
            this.constructor = t
          }
          t.prototype = n === null ? Object.create(n) : ((r.prototype = n.prototype), new r())
        }
      })()
    Object.defineProperty(B, "__esModule", { value: !0 })
    B.basicTypes =
      B.BasicType =
      B.TParamList =
      B.TParam =
      B.param =
      B.TFunc =
      B.func =
      B.TProp =
      B.TOptional =
      B.opt =
      B.TIface =
      B.iface =
      B.TEnumLiteral =
      B.enumlit =
      B.TEnumType =
      B.enumtype =
      B.TIntersection =
      B.intersection =
      B.TUnion =
      B.union =
      B.TTuple =
      B.tuple =
      B.TArray =
      B.array =
      B.TLiteral =
      B.lit =
      B.TName =
      B.name =
      B.TType =
        void 0
    var by = Zs(),
      Ee = (function () {
        function e() {}
        return e
      })()
    B.TType = Ee
    function Ut(e) {
      return typeof e === "string" ? wy(e) : e
    }
    function xu(e, t) {
      var n = e[t]
      if (!n) throw Error("Unknown type " + t)
      return n
    }
    function wy(e) {
      return new bu(e)
    }
    B.name = wy
    var bu = (function (e) {
      De(t, e)
      function t(n) {
        var r = e.call(this) || this
        return ((r.name = n), (r._failMsg = "is not a " + n), r)
      }
      return (
        (t.prototype.getChecker = function (n, r, o) {
          var i = this,
            a = xu(n, this.name),
            l = a.getChecker(n, r, o)
          if (a instanceof be || a instanceof t) return l
          return function (c, p) {
            return l(c, p) ? !0 : p.fail(null, i._failMsg, 0)
          }
        }),
        t
      )
    })(Ee)
    B.TName = bu
    function Tv(e) {
      return new wu(e)
    }
    B.lit = Tv
    var wu = (function (e) {
      De(t, e)
      function t(n) {
        var r = e.call(this) || this
        return ((r.value = n), (r.name = JSON.stringify(n)), (r._failMsg = "is not " + r.name), r)
      }
      return (
        (t.prototype.getChecker = function (n, r) {
          var o = this
          return function (i, a) {
            return i === o.value ? !0 : a.fail(null, o._failMsg, -1)
          }
        }),
        t
      )
    })(Ee)
    B.TLiteral = wu
    function Ev(e) {
      return new vy(Ut(e))
    }
    B.array = Ev
    var vy = (function (e) {
      De(t, e)
      function t(n) {
        var r = e.call(this) || this
        return ((r.ttype = n), r)
      }
      return (
        (t.prototype.getChecker = function (n, r) {
          var o = this.ttype.getChecker(n, r)
          return function (i, a) {
            if (!Array.isArray(i)) return a.fail(null, "is not an array", 0)
            for (var l = 0; l < i.length; l++) {
              var c = o(i[l], a)
              if (!c) return a.fail(l, null, 1)
            }
            return !0
          }
        }),
        t
      )
    })(Ee)
    B.TArray = vy
    function Iv() {
      var e = []
      for (var t = 0; t < arguments.length; t++) e[t] = arguments[t]
      return new Ry(
        e.map(function (n) {
          return Ut(n)
        }),
      )
    }
    B.tuple = Iv
    var Ry = (function (e) {
      De(t, e)
      function t(n) {
        var r = e.call(this) || this
        return ((r.ttypes = n), r)
      }
      return (
        (t.prototype.getChecker = function (n, r) {
          var o = this.ttypes.map(function (a) {
              return a.getChecker(n, r)
            }),
            i = function (a, l) {
              if (!Array.isArray(a)) return l.fail(null, "is not an array", 0)
              for (var c = 0; c < o.length; c++) {
                var p = o[c](a[c], l)
                if (!p) return l.fail(c, null, 1)
              }
              return !0
            }
          if (!r) return i
          return function (a, l) {
            if (!i(a, l)) return !1
            return a.length <= o.length ? !0 : l.fail(o.length, "is extraneous", 2)
          }
        }),
        t
      )
    })(Ee)
    B.TTuple = Ry
    function Av() {
      var e = []
      for (var t = 0; t < arguments.length; t++) e[t] = arguments[t]
      return new Sy(
        e.map(function (n) {
          return Ut(n)
        }),
      )
    }
    B.union = Av
    var Sy = (function (e) {
      De(t, e)
      function t(n) {
        var r = e.call(this) || this
        r.ttypes = n
        var o = n
            .map(function (a) {
              return a instanceof bu || a instanceof wu ? a.name : null
            })
            .filter(function (a) {
              return a
            }),
          i = n.length - o.length
        if (o.length) {
          if (i > 0) o.push(i + " more")
          r._failMsg = "is none of " + o.join(", ")
        } else r._failMsg = "is none of " + i + " types"
        return r
      }
      return (
        (t.prototype.getChecker = function (n, r) {
          var o = this,
            i = this.ttypes.map(function (a) {
              return a.getChecker(n, r)
            })
          return function (a, l) {
            var c = l.unionResolver()
            for (var p = 0; p < i.length; p++) {
              var f = i[p](a, c.createContext())
              if (f) return !0
            }
            return (l.resolveUnion(c), l.fail(null, o._failMsg, 0))
          }
        }),
        t
      )
    })(Ee)
    B.TUnion = Sy
    function Pv() {
      var e = []
      for (var t = 0; t < arguments.length; t++) e[t] = arguments[t]
      return new _y(
        e.map(function (n) {
          return Ut(n)
        }),
      )
    }
    B.intersection = Pv
    var _y = (function (e) {
      De(t, e)
      function t(n) {
        var r = e.call(this) || this
        return ((r.ttypes = n), r)
      }
      return (
        (t.prototype.getChecker = function (n, r) {
          var o = new Set(),
            i = this.ttypes.map(function (a) {
              return a.getChecker(n, r, o)
            })
          return function (a, l) {
            var c = i.every(function (p) {
              return p(a, l)
            })
            if (c) return !0
            return l.fail(null, null, 0)
          }
        }),
        t
      )
    })(Ee)
    B.TIntersection = _y
    function Cv(e) {
      return new vu(e)
    }
    B.enumtype = Cv
    var vu = (function (e) {
      De(t, e)
      function t(n) {
        var r = e.call(this) || this
        return (
          (r.members = n),
          (r.validValues = new Set()),
          (r._failMsg = "is not a valid enum value"),
          (r.validValues = new Set(
            Object.keys(n).map(function (o) {
              return n[o]
            }),
          )),
          r
        )
      }
      return (
        (t.prototype.getChecker = function (n, r) {
          var o = this
          return function (i, a) {
            return o.validValues.has(i) ? !0 : a.fail(null, o._failMsg, 0)
          }
        }),
        t
      )
    })(Ee)
    B.TEnumType = vu
    function Ov(e, t) {
      return new Ty(e, t)
    }
    B.enumlit = Ov
    var Ty = (function (e) {
      De(t, e)
      function t(n, r) {
        var o = e.call(this) || this
        return ((o.enumName = n), (o.prop = r), (o._failMsg = "is not " + n + "." + r), o)
      }
      return (
        (t.prototype.getChecker = function (n, r) {
          var o = this,
            i = xu(n, this.enumName)
          if (!(i instanceof vu))
            throw Error("Type " + this.enumName + " used in enumlit is not an enum type")
          var a = i.members[this.prop]
          if (!i.members.hasOwnProperty(this.prop))
            throw Error("Unknown value " + this.enumName + "." + this.prop + " used in enumlit")
          return function (l, c) {
            return l === a ? !0 : c.fail(null, o._failMsg, -1)
          }
        }),
        t
      )
    })(Ee)
    B.TEnumLiteral = Ty
    function Bv(e) {
      return Object.keys(e).map(function (t) {
        return Nv(t, e[t])
      })
    }
    function Nv(e, t) {
      return t instanceof Ru ? new gu(e, t.ttype, !0) : new gu(e, Ut(t), !1)
    }
    function Dv(e, t) {
      return new Ey(e, Bv(t))
    }
    B.iface = Dv
    var Ey = (function (e) {
      De(t, e)
      function t(n, r) {
        var o = e.call(this) || this
        return (
          (o.bases = n),
          (o.props = r),
          (o.propSet = new Set(
            r.map(function (i) {
              return i.name
            }),
          )),
          o
        )
      }
      return (
        (t.prototype.getChecker = function (n, r, o) {
          var i = this,
            a = this.bases.map(function (y) {
              return xu(n, y).getChecker(n, r)
            }),
            l = this.props.map(function (y) {
              return y.ttype.getChecker(n, r)
            }),
            c = new by.NoopContext(),
            p = this.props.map(function (y, g) {
              return !y.isOpt && !l[g](void 0, c)
            }),
            f = function (y, g) {
              if (typeof y !== "object" || y === null) return g.fail(null, "is not an object", 0)
              for (var x = 0; x < a.length; x++) if (!a[x](y, g)) return !1
              for (var x = 0; x < l.length; x++) {
                var w = i.props[x].name,
                  R = y[w]
                if (R === void 0) {
                  if (p[x]) return g.fail(w, "is missing", 1)
                } else {
                  var T = l[x](R, g)
                  if (!T) return g.fail(w, null, 1)
                }
              }
              return !0
            }
          if (!r) return f
          var h = this.propSet
          if (o)
            (this.propSet.forEach(function (y) {
              return o.add(y)
            }),
              (h = o))
          return function (y, g) {
            if (!f(y, g)) return !1
            for (var x in y) if (!h.has(x)) return g.fail(x, "is extraneous", 2)
            return !0
          }
        }),
        t
      )
    })(Ee)
    B.TIface = Ey
    function Lv(e) {
      return new Ru(Ut(e))
    }
    B.opt = Lv
    var Ru = (function (e) {
      De(t, e)
      function t(n) {
        var r = e.call(this) || this
        return ((r.ttype = n), r)
      }
      return (
        (t.prototype.getChecker = function (n, r) {
          var o = this.ttype.getChecker(n, r)
          return function (i, a) {
            return i === void 0 || o(i, a)
          }
        }),
        t
      )
    })(Ee)
    B.TOptional = Ru
    var gu = (function () {
      function e(t, n, r) {
        ;((this.name = t), (this.ttype = n), (this.isOpt = r))
      }
      return e
    })()
    B.TProp = gu
    function Mv(e) {
      var t = []
      for (var n = 1; n < arguments.length; n++) t[n - 1] = arguments[n]
      return new Iy(new Py(t), Ut(e))
    }
    B.func = Mv
    var Iy = (function (e) {
      De(t, e)
      function t(n, r) {
        var o = e.call(this) || this
        return ((o.paramList = n), (o.result = r), o)
      }
      return (
        (t.prototype.getChecker = function (n, r) {
          return function (o, i) {
            return typeof o === "function" ? !0 : i.fail(null, "is not a function", 0)
          }
        }),
        t
      )
    })(Ee)
    B.TFunc = Iy
    function jv(e, t, n) {
      return new Ay(e, Ut(t), Boolean(n))
    }
    B.param = jv
    var Ay = (function () {
      function e(t, n, r) {
        ;((this.name = t), (this.ttype = n), (this.isOpt = r))
      }
      return e
    })()
    B.TParam = Ay
    var Py = (function (e) {
      De(t, e)
      function t(n) {
        var r = e.call(this) || this
        return ((r.params = n), r)
      }
      return (
        (t.prototype.getChecker = function (n, r) {
          var o = this,
            i = this.params.map(function (p) {
              return p.ttype.getChecker(n, r)
            }),
            a = new by.NoopContext(),
            l = this.params.map(function (p, f) {
              return !p.isOpt && !i[f](void 0, a)
            }),
            c = function (p, f) {
              if (!Array.isArray(p)) return f.fail(null, "is not an array", 0)
              for (var h = 0; h < i.length; h++) {
                var y = o.params[h]
                if (p[h] === void 0) {
                  if (l[h]) return f.fail(y.name, "is missing", 1)
                } else {
                  var g = i[h](p[h], f)
                  if (!g) return f.fail(y.name, null, 1)
                }
              }
              return !0
            }
          if (!r) return c
          return function (p, f) {
            if (!c(p, f)) return !1
            return p.length <= i.length ? !0 : f.fail(i.length, "is extraneous", 2)
          }
        }),
        t
      )
    })(Ee)
    B.TParamList = Py
    var be = (function (e) {
      De(t, e)
      function t(n, r) {
        var o = e.call(this) || this
        return ((o.validator = n), (o.message = r), o)
      }
      return (
        (t.prototype.getChecker = function (n, r) {
          var o = this
          return function (i, a) {
            return o.validator(i) ? !0 : a.fail(null, o.message, 0)
          }
        }),
        t
      )
    })(Ee)
    B.BasicType = be
    B.basicTypes = {
      any: new be(function (e) {
        return !0
      }, "is invalid"),
      number: new be(function (e) {
        return typeof e === "number"
      }, "is not a number"),
      object: new be(function (e) {
        return typeof e === "object" && e
      }, "is not an object"),
      boolean: new be(function (e) {
        return typeof e === "boolean"
      }, "is not a boolean"),
      string: new be(function (e) {
        return typeof e === "string"
      }, "is not a string"),
      symbol: new be(function (e) {
        return typeof e === "symbol"
      }, "is not a symbol"),
      void: new be(function (e) {
        return e == null
      }, "is not void"),
      undefined: new be(function (e) {
        return e === void 0
      }, "is not undefined"),
      null: new be(function (e) {
        return e === null
      }, "is not null"),
      never: new be(function (e) {
        return !1
      }, "is unexpected"),
      Date: new be(xy("[object Date]"), "is not a Date"),
      RegExp: new be(xy("[object RegExp]"), "is not a RegExp"),
    }
    var Fv = Object.prototype.toString
    function xy(e) {
      return function (t) {
        return typeof t === "object" && t && Fv.call(t) === e
      }
    }
    if (typeof Buffer < "u")
      B.basicTypes.Buffer = new be(function (e) {
        return Buffer.isBuffer(e)
      }, "is not a Buffer")
    var Hv = function (e) {
      B.basicTypes[e.name] = new be(function (t) {
        return t instanceof e
      }, "is not a " + e.name)
    }
    for (
      Or = 0,
        eo = [
          Int8Array,
          Uint8Array,
          Uint8ClampedArray,
          Int16Array,
          Uint16Array,
          Int32Array,
          Uint32Array,
          Float32Array,
          Float64Array,
          ArrayBuffer,
        ];
      Or < eo.length;
      Or++
    )
      ((ku = eo[Or]), Hv(ku))
    var ku, Or, eo
  })
  var _u = Gn(function (z) {
    "use strict"
    var qv =
      (z && z.__spreadArrays) ||
      function () {
        for (var e = 0, t = 0, n = arguments.length; t < n; t++) e += arguments[t].length
        for (var r = Array(e), o = 0, t = 0; t < n; t++)
          for (var i = arguments[t], a = 0, l = i.length; a < l; a++, o++) r[o] = i[a]
        return r
      }
    Object.defineProperty(z, "__esModule", { value: !0 })
    z.Checker = z.createCheckers = void 0
    var Br = Su(),
      Ln = Zs(),
      se = Su()
    Object.defineProperty(z, "TArray", {
      enumerable: !0,
      get: function () {
        return se.TArray
      },
    })
    Object.defineProperty(z, "TEnumType", {
      enumerable: !0,
      get: function () {
        return se.TEnumType
      },
    })
    Object.defineProperty(z, "TEnumLiteral", {
      enumerable: !0,
      get: function () {
        return se.TEnumLiteral
      },
    })
    Object.defineProperty(z, "TFunc", {
      enumerable: !0,
      get: function () {
        return se.TFunc
      },
    })
    Object.defineProperty(z, "TIface", {
      enumerable: !0,
      get: function () {
        return se.TIface
      },
    })
    Object.defineProperty(z, "TLiteral", {
      enumerable: !0,
      get: function () {
        return se.TLiteral
      },
    })
    Object.defineProperty(z, "TName", {
      enumerable: !0,
      get: function () {
        return se.TName
      },
    })
    Object.defineProperty(z, "TOptional", {
      enumerable: !0,
      get: function () {
        return se.TOptional
      },
    })
    Object.defineProperty(z, "TParam", {
      enumerable: !0,
      get: function () {
        return se.TParam
      },
    })
    Object.defineProperty(z, "TParamList", {
      enumerable: !0,
      get: function () {
        return se.TParamList
      },
    })
    Object.defineProperty(z, "TProp", {
      enumerable: !0,
      get: function () {
        return se.TProp
      },
    })
    Object.defineProperty(z, "TTuple", {
      enumerable: !0,
      get: function () {
        return se.TTuple
      },
    })
    Object.defineProperty(z, "TType", {
      enumerable: !0,
      get: function () {
        return se.TType
      },
    })
    Object.defineProperty(z, "TUnion", {
      enumerable: !0,
      get: function () {
        return se.TUnion
      },
    })
    Object.defineProperty(z, "TIntersection", {
      enumerable: !0,
      get: function () {
        return se.TIntersection
      },
    })
    Object.defineProperty(z, "array", {
      enumerable: !0,
      get: function () {
        return se.array
      },
    })
    Object.defineProperty(z, "enumlit", {
      enumerable: !0,
      get: function () {
        return se.enumlit
      },
    })
    Object.defineProperty(z, "enumtype", {
      enumerable: !0,
      get: function () {
        return se.enumtype
      },
    })
    Object.defineProperty(z, "func", {
      enumerable: !0,
      get: function () {
        return se.func
      },
    })
    Object.defineProperty(z, "iface", {
      enumerable: !0,
      get: function () {
        return se.iface
      },
    })
    Object.defineProperty(z, "lit", {
      enumerable: !0,
      get: function () {
        return se.lit
      },
    })
    Object.defineProperty(z, "name", {
      enumerable: !0,
      get: function () {
        return se.name
      },
    })
    Object.defineProperty(z, "opt", {
      enumerable: !0,
      get: function () {
        return se.opt
      },
    })
    Object.defineProperty(z, "param", {
      enumerable: !0,
      get: function () {
        return se.param
      },
    })
    Object.defineProperty(z, "tuple", {
      enumerable: !0,
      get: function () {
        return se.tuple
      },
    })
    Object.defineProperty(z, "union", {
      enumerable: !0,
      get: function () {
        return se.union
      },
    })
    Object.defineProperty(z, "intersection", {
      enumerable: !0,
      get: function () {
        return se.intersection
      },
    })
    Object.defineProperty(z, "BasicType", {
      enumerable: !0,
      get: function () {
        return se.BasicType
      },
    })
    var $v = Zs()
    Object.defineProperty(z, "VError", {
      enumerable: !0,
      get: function () {
        return $v.VError
      },
    })
    function Uv() {
      var e = []
      for (var t = 0; t < arguments.length; t++) e[t] = arguments[t]
      var n = Object.assign.apply(Object, qv([{}, Br.basicTypes], e)),
        r = {}
      for (var o = 0, i = e; o < i.length; o++) {
        var a = i[o]
        for (var l = 0, c = Object.keys(a); l < c.length; l++) {
          var p = c[l]
          r[p] = new Cy(n, a[p])
        }
      }
      return r
    }
    z.createCheckers = Uv
    var Cy = (function () {
      function e(t, n, r) {
        if (r === void 0) r = "value"
        if (
          ((this.suite = t),
          (this.ttype = n),
          (this._path = r),
          (this.props = new Map()),
          n instanceof Br.TIface)
        )
          for (var o = 0, i = n.props; o < i.length; o++) {
            var a = i[o]
            this.props.set(a.name, a.ttype)
          }
        ;((this.checkerPlain = this.ttype.getChecker(t, !1)),
          (this.checkerStrict = this.ttype.getChecker(t, !0)))
      }
      return (
        (e.prototype.setReportedPath = function (t) {
          this._path = t
        }),
        (e.prototype.check = function (t) {
          return this._doCheck(this.checkerPlain, t)
        }),
        (e.prototype.test = function (t) {
          return this.checkerPlain(t, new Ln.NoopContext())
        }),
        (e.prototype.validate = function (t) {
          return this._doValidate(this.checkerPlain, t)
        }),
        (e.prototype.strictCheck = function (t) {
          return this._doCheck(this.checkerStrict, t)
        }),
        (e.prototype.strictTest = function (t) {
          return this.checkerStrict(t, new Ln.NoopContext())
        }),
        (e.prototype.strictValidate = function (t) {
          return this._doValidate(this.checkerStrict, t)
        }),
        (e.prototype.getProp = function (t) {
          var n = this.props.get(t)
          if (!n) throw Error("Type has no property " + t)
          return new e(this.suite, n, this._path + "." + t)
        }),
        (e.prototype.methodArgs = function (t) {
          var n = this._getMethod(t)
          return new e(this.suite, n.paramList)
        }),
        (e.prototype.methodResult = function (t) {
          var n = this._getMethod(t)
          return new e(this.suite, n.result)
        }),
        (e.prototype.getArgs = function () {
          if (!(this.ttype instanceof Br.TFunc)) throw Error("getArgs() applied to non-function")
          return new e(this.suite, this.ttype.paramList)
        }),
        (e.prototype.getResult = function () {
          if (!(this.ttype instanceof Br.TFunc)) throw Error("getResult() applied to non-function")
          return new e(this.suite, this.ttype.result)
        }),
        (e.prototype.getType = function () {
          return this.ttype
        }),
        (e.prototype._doCheck = function (t, n) {
          var r = new Ln.NoopContext()
          if (!t(n, r)) {
            var o = new Ln.DetailContext()
            throw (t(n, o), o.getError(this._path))
          }
        }),
        (e.prototype._doValidate = function (t, n) {
          var r = new Ln.NoopContext()
          if (t(n, r)) return null
          var o = new Ln.DetailContext()
          return (t(n, o), o.getErrorDetail(this._path))
        }),
        (e.prototype._getMethod = function (t) {
          var n = this.props.get(t)
          if (!n) throw Error("Type has no property " + t)
          if (!(n instanceof Br.TFunc)) throw Error("Property " + t + " is not a method")
          return n
        }),
        e
      )
    })()
    z.Checker = Cy
  })
  var yk = Gn(function (Yr) {
    "use strict"
    Yr.__esModule = !0
    Yr.LinesAndColumns = void 0
    var Oo = `
`,
      hk = "\r",
      mk = (function () {
        function e(t) {
          this.string = t
          var n = [0]
          for (var r = 0; r < t.length;)
            switch (t[r]) {
              case Oo:
                ;((r += Oo.length), n.push(r))
                break
              case hk:
                if (((r += hk.length), t[r] === Oo)) r += Oo.length
                n.push(r)
                break
              default:
                r++
                break
            }
          this.offsets = n
        }
        return (
          (e.prototype.locationForIndex = function (t) {
            if (t < 0 || t > this.string.length) return null
            var n = 0,
              r = this.offsets
            while (r[n + 1] <= t) n++
            var o = t - r[n]
            return { line: n, column: o }
          }),
          (e.prototype.indexForLocation = function (t) {
            var { line: n, column: r } = t
            if (n < 0 || n >= this.offsets.length) return null
            if (r < 0 || r > this.lengthOfLine(n)) return null
            return this.offsets[n] + r
          }),
          (e.prototype.lengthOfLine = function (t) {
            var n = this.offsets[t],
              r = t === this.offsets.length - 1 ? this.string.length : this.offsets[t + 1]
            return r - n
          }),
          e
        )
      })()
    Yr.LinesAndColumns = mk
    Yr.default = mk
  })
  var Ia = {}
  Ot(Ia, {
    RequestAuth: () => mr,
    authContext: () => nb,
    authExtension: () => V1,
    requireSession: () => rb,
  })
  var Ea = {}
  Ot(Ea, {
    BODY_RUNTIME: () => Rn,
    BUNNY_BUILDER_BRAND: () => wa,
    BUNNY_PLUGIN_EXTEND: () => An,
    Bunny: () => Pn,
    BunnyError: () => j,
    DEFAULT_BODY_LIMIT_BYTES: () => Je,
    DEFAULT_MAX_FORM_FIELDS: () => ks,
    DEFAULT_MAX_JSON_DEPTH: () => Bt,
    DEFAULT_RESPONSE_HEADERS: () => ft,
    DEFAULT_SECURITY: () => Qe,
    ENV_PLUGIN_NAME: () => on,
    EnvParseError: () => Ss,
    FORBIDDEN_JSON_KEYS: () => Rl,
    GroupBuilder: () => et,
    MINIMAL_SECURITY: () => Sl,
    PrototypePollutionError: () => Ae,
    RouteBuilder: () => ve,
    SECRET_PATHS: () => _s,
    SUPPRESSED_HEADERS: () => vl,
    SchemaValidationError: () => Pe,
    VERSION: () => ba,
    WS_RUNTIME: () => bs,
    accepted: () => Bl,
    acceptsEncoding: () => b1,
    app: () => Sn,
    applyDefaultHeaders: () => rs,
    applyMiddleware: () => He,
    asBunnyError: () => zn,
    assertJsonDepth: () => ss,
    assertNoProtoKeys: () => Nt,
    badRequest: () => Ll,
    bunny: () => k1,
    clientIp: () => rn,
    coerce: () => dt,
    compileChain: () => Qc,
    conflict: () => Hl,
    createError: () => xl,
    created: () => Ol,
    currentEnv: () => Rs,
    decorate: () => _n,
    defineEnv: () => qt,
    derive: () => Tn,
    errorResponse: () => Zn,
    errorWireStatus: () => _a,
    etag: () => C1,
    file: () => w1,
    forbidden: () => jl,
    formDataToObject: () => Ac,
    fromPlainRouter: () => Ts,
    generateRequestId: () => Ra,
    getRequestId: () => _1,
    getSecretPaths: () => o1,
    group: () => u1,
    html: () => Vl,
    invoke: () => Is,
    isClientError: () => P1,
    isSafeRequestId: () => va,
    isStandardSchema: () => sc,
    isThenable: () => U,
    joinPaths: () => we,
    jsonResponse: () => Me,
    lazy: () => l1,
    limitBody: () => ra,
    markSecrets: () => ma,
    middlewareTag: () => pa,
    noContent: () => Nl,
    notFound: () => Fl,
    ok: () => Cl,
    onError: () => zc,
    onFinish: () => Xc,
    onStart: () => Jc,
    onSuccess: () => Gc,
    parseBodyAuto: () => na,
    parseEnv: () => s1,
    parseJsonBody: () => ea,
    parseStandard: () => rc,
    parseStandardSync: () => Lt,
    payloadTooLarge: () => Ht,
    problem: () => A1,
    problemJson: () => I1,
    projectRoute: () => Ps,
    projectRoutes: () => M1,
    readBytesBody: () => vn,
    readTextBody: () => or,
    redirect: () => Dl,
    requestPathname: () => zl,
    resolveRequestId: () => R1,
    resource: () => x1,
    route: () => pr,
    runExamples: () => U1,
    secret: () => i1,
    setClientIp: () => Ft,
    setRequestId: () => S1,
    sse: () => Wl,
    stream: () => Jl,
    tagMiddleware: () => Fe,
    testApp: () => L1,
    text: () => Ul,
    timeoutError: () => ds,
    timingSafeEqualStr: () => O1,
    toClientManifest: () => $1,
    toMCPManifest: () => q1,
    toOpenAPI: () => H1,
    tooManyRequests: () => $l,
    trackServer: () => mt,
    unauthorized: () => Ml,
    unprocessable: () => ql,
    useEnv: () => n1,
    validateResponses: () => N1,
    withEnv: () => ha,
    withTimeout: () => hs,
    xxh3: () => fr,
  })
  var pr = {}
  Ot(pr, {
    delete: () => m1,
    get: () => xa,
    head: () => Mx,
    lazy: () => Hx,
    options: () => jx,
    patch: () => h1,
    post: () => d1,
    put: () => Fx,
  })
  var Aa = {}
  Ot(Aa, { cors: () => lb })
  var Ca = {}
  Ot(Ca, { etag: () => z1, etagMiddleware: () => db, matchesIfNoneMatch: () => Pa })
  var Na = {}
  Ot(Na, {
    DEFAULT_SCALAR_CDN_URL: () => tp,
    fallbackConverter: () => Oa,
    firstConverter: () => Cs,
    generate: () => Os,
    isStandardSchema: () => X1,
    openapiHandlers: () => np,
    scalarHtml: () => Ns,
    standardJsonSchemaConverter: () => an,
    stripJsonSchemaDialect: () => Cn,
    swaggerHtml: () => Ds,
  })
  var La = {}
  Ot(La, { valibotConverter: () => Bb })
  var Ka = {}
  Ot(Ka, {
    BASE64_REGEX: () => dp,
    BIC_REGEX: () => hp,
    CUID2_REGEX: () => mp,
    DECIMAL_REGEX: () => yp,
    DIGITS_REGEX: () => gp,
    DOMAIN_REGEX: () => kp,
    EMAIL_REGEX: () => xp,
    EMOJI_REGEX: () => bp,
    HEXADECIMAL_REGEX: () => wp,
    HEX_COLOR_REGEX: () => vp,
    IMEI_REGEX: () => Rp,
    IPV4_REGEX: () => Sp,
    IPV6_REGEX: () => _p,
    IP_REGEX: () => Tp,
    ISO_DATE_REGEX: () => Ep,
    ISO_DATE_TIME_REGEX: () => Ip,
    ISO_DATE_TIME_SECOND_REGEX: () => Ap,
    ISO_TIMESTAMP_REGEX: () => Op,
    ISO_TIME_REGEX: () => Pp,
    ISO_TIME_SECOND_REGEX: () => Cp,
    ISO_WEEK_REGEX: () => Bp,
    ISRC_REGEX: () => Dp,
    JWS_COMPACT_REGEX: () => Np,
    KSUID_REGEX: () => Lp,
    MAC48_REGEX: () => Mp,
    MAC64_REGEX: () => jp,
    MAC_REGEX: () => Fp,
    NANO_ID_REGEX: () => Hp,
    OCTAL_REGEX: () => qp,
    RFC_EMAIL_REGEX: () => $p,
    SLUG_REGEX: () => Up,
    ULID_REGEX: () => Vp,
    UUID_REGEX: () => Wp,
    ValiError: () => yt,
    _addIssue: () => b,
    _cloneDataset: () => js,
    _formatCase: () => wr,
    _getByteCount: () => vr,
    _getCodePointCount: () => Rr,
    _getGraphemeCount: () => Sr,
    _getLastMetadata: () => $s,
    _getWordCount: () => _r,
    _isLuhnAlgo: () => Ua,
    _isSameValueZero: () => Fs,
    _isValidObjectKey: () => pn,
    _isValueMatch: () => Tr,
    _joinExpects: () => Ce,
    _standardSchema: () => A,
    _stringify: () => ue,
    any: () => Rh,
    args: () => cp,
    argsAsync: () => pp,
    array: () => Sh,
    arrayAsync: () => _h,
    assert: () => rw,
    awaitAsync: () => fp,
    base64: () => Jp,
    bic: () => Gp,
    bigint: () => Th,
    blob: () => Eh,
    boolean: () => Ih,
    brand: () => zp,
    bytes: () => Xp,
    cache: () => sw,
    cacheAsync: () => ow,
    check: () => Kp,
    checkAsync: () => Qp,
    checkItems: () => Yp,
    checkItemsAsync: () => Zp,
    codePoints: () => ef,
    config: () => iw,
    creditCard: () => tf,
    cuid2: () => nf,
    custom: () => Ah,
    customAsync: () => Ph,
    date: () => Ch,
    decimal: () => rf,
    deleteGlobalConfig: () => Lb,
    deleteGlobalMessage: () => jb,
    deleteSchemaMessage: () => Hb,
    deleteSpecificMessage: () => $b,
    description: () => sf,
    digits: () => of,
    domain: () => af,
    email: () => uf,
    emoji: () => lf,
    empty: () => cf,
    endsWith: () => pf,
    entries: () => ff,
    entriesFromList: () => Ub,
    entriesFromObjects: () => Vb,
    enum: () => Oh,
    enum_: () => Oh,
    everyItem: () => df,
    exactOptional: () => Bh,
    exactOptionalAsync: () => Nh,
    examples: () => hf,
    excludes: () => mf,
    fallback: () => aw,
    fallbackAsync: () => uw,
    file: () => Dh,
    filterItems: () => yf,
    findItem: () => gf,
    finite: () => kf,
    flatten: () => lw,
    flavor: () => xf,
    forward: () => cw,
    forwardAsync: () => pw,
    function: () => Lh,
    function_: () => Lh,
    getDefault: () => me,
    getDefaults: () => Fa,
    getDefaultsAsync: () => Ha,
    getDescription: () => fw,
    getDotPath: () => Va,
    getExamples: () => dw,
    getFallback: () => Oe,
    getFallbacks: () => qa,
    getFallbacksAsync: () => $a,
    getGlobalConfig: () => On,
    getGlobalMessage: () => ap,
    getMetadata: () => hw,
    getSchemaMessage: () => up,
    getSpecificMessage: () => lp,
    getTitle: () => mw,
    graphemes: () => bf,
    gtValue: () => wf,
    guard: () => vf,
    hash: () => Rf,
    hexColor: () => _f,
    hexadecimal: () => Sf,
    imei: () => Tf,
    includes: () => Ef,
    instance: () => Mh,
    integer: () => If,
    intersect: () => jh,
    intersectAsync: () => Fh,
    ip: () => Af,
    ipv4: () => Pf,
    ipv6: () => Cf,
    is: () => yw,
    isOfKind: () => Wb,
    isOfType: () => Jb,
    isValiError: () => Gb,
    isbn: () => Of,
    isoDate: () => Nf,
    isoDateTime: () => Df,
    isoDateTimeSecond: () => Lf,
    isoTime: () => Mf,
    isoTimeSecond: () => jf,
    isoTimestamp: () => Ff,
    isoWeek: () => Hf,
    isrc: () => Bf,
    jwsCompact: () => qf,
    keyof: () => gw,
    ksuid: () => $f,
    lazy: () => Hh,
    lazyAsync: () => qh,
    length: () => Uf,
    literal: () => $h,
    looseObject: () => Uh,
    looseObjectAsync: () => Vh,
    looseTuple: () => Wh,
    looseTupleAsync: () => Jh,
    ltValue: () => Vf,
    mac: () => Wf,
    mac48: () => Jf,
    mac64: () => Gf,
    map: () => Gh,
    mapAsync: () => zh,
    mapItems: () => zf,
    maxBytes: () => Xf,
    maxCodePoints: () => Kf,
    maxEntries: () => Qf,
    maxGraphemes: () => Yf,
    maxLength: () => Zf,
    maxSize: () => ed,
    maxValue: () => td,
    maxWords: () => nd,
    message: () => kw,
    metadata: () => rd,
    mimeType: () => sd,
    minBytes: () => od,
    minCodePoints: () => id,
    minEntries: () => ad,
    minGraphemes: () => ud,
    minLength: () => ld,
    minSize: () => cd,
    minValue: () => pd,
    minWords: () => fd,
    multipleOf: () => dd,
    nan: () => Xh,
    nanoid: () => hd,
    never: () => Kh,
    nonEmpty: () => md,
    nonNullable: () => Qh,
    nonNullableAsync: () => Yh,
    nonNullish: () => Zh,
    nonNullishAsync: () => em,
    nonOptional: () => Wa,
    nonOptionalAsync: () => Ja,
    nonTrimmed: () => yd,
    normalize: () => gd,
    notBytes: () => kd,
    notCodePoints: () => xd,
    notEntries: () => bd,
    notGraphemes: () => wd,
    notLength: () => vd,
    notSize: () => Rd,
    notValue: () => Sd,
    notValues: () => _d,
    notWords: () => Td,
    null: () => tm,
    null_: () => tm,
    nullable: () => nm,
    nullableAsync: () => rm,
    nullish: () => sm,
    nullishAsync: () => om,
    number: () => im,
    object: () => am,
    objectAsync: () => um,
    objectWithRest: () => lm,
    objectWithRestAsync: () => cm,
    octal: () => Ed,
    omit: () => xw,
    optional: () => Ga,
    optionalAsync: () => za,
    parse: () => Dm,
    parseAsync: () => Lm,
    parseBoolean: () => Id,
    parseJson: () => Ad,
    parser: () => bw,
    parserAsync: () => ww,
    partial: () => vw,
    partialAsync: () => Rw,
    partialCheck: () => Cd,
    partialCheckAsync: () => Od,
    pick: () => Sw,
    picklist: () => Xa,
    pipe: () => _w,
    pipeAsync: () => Tw,
    promise: () => pm,
    rawCheck: () => Bd,
    rawCheckAsync: () => Nd,
    rawTransform: () => Dd,
    rawTransformAsync: () => Ld,
    readonly: () => Md,
    record: () => fm,
    recordAsync: () => dm,
    reduceItems: () => jd,
    regex: () => Fd,
    required: () => Ew,
    requiredAsync: () => Iw,
    returns: () => Hd,
    returnsAsync: () => qd,
    rfcEmail: () => $d,
    safeInteger: () => Ud,
    safeParse: () => Mm,
    safeParseAsync: () => jm,
    safeParser: () => Aw,
    safeParserAsync: () => Pw,
    set: () => hm,
    setAsync: () => mm,
    setGlobalConfig: () => Db,
    setGlobalMessage: () => Mb,
    setSchemaMessage: () => Fb,
    setSpecificMessage: () => qb,
    size: () => Vd,
    slug: () => Wd,
    someItem: () => Jd,
    sortItems: () => Gd,
    startsWith: () => zd,
    strictObject: () => ym,
    strictObjectAsync: () => gm,
    strictTuple: () => km,
    strictTupleAsync: () => xm,
    string: () => bm,
    stringifyJson: () => Xd,
    summarize: () => Cw,
    symbol: () => wm,
    title: () => Kd,
    toBigint: () => Qd,
    toBoolean: () => Yd,
    toCamelCase: () => Zd,
    toDate: () => eh,
    toKebabCase: () => th,
    toLowerCase: () => nh,
    toMaxValue: () => rh,
    toMinValue: () => sh,
    toNumber: () => oh,
    toPascalCase: () => ih,
    toSnakeCase: () => ah,
    toString: () => uh,
    toUpperCase: () => lh,
    transform: () => ch,
    transformAsync: () => ph,
    trim: () => fh,
    trimEnd: () => dh,
    trimStart: () => mh,
    trimmed: () => hh,
    tuple: () => vm,
    tupleAsync: () => Rm,
    tupleWithRest: () => Sm,
    tupleWithRestAsync: () => _m,
    ulid: () => yh,
    undefined: () => Tm,
    undefined_: () => Tm,
    undefinedable: () => Em,
    undefinedableAsync: () => Im,
    union: () => Am,
    unionAsync: () => Pm,
    unknown: () => Cm,
    unwrap: () => Ow,
    url: () => gh,
    uuid: () => kh,
    value: () => xh,
    values: () => bh,
    variant: () => Om,
    variantAsync: () => Bm,
    void: () => Nm,
    void_: () => Nm,
    words: () => wh,
  })
  function Vk(e) {
    return e.charAt(0).toUpperCase() + e.slice(1)
  }
  function ml({ name: e, value: t = "", ...n }) {
    let r = [`${e}=${encodeURIComponent(t)}`]
    if (n.domain) r.push(`Domain=${n.domain}`)
    if ((r.push(`Path=${n.path ?? "/"}`), n.expires !== void 0))
      r.push(`Expires=${new Date(n.expires).toUTCString()}`)
    if (n.maxAge !== void 0) r.push(`Max-Age=${Math.trunc(n.maxAge)}`)
    if (n.secure) r.push("Secure")
    if (n.httpOnly) r.push("HttpOnly")
    if (n.partitioned) r.push("Partitioned")
    return (r.push(`SameSite=${Vk(n.sameSite ?? "lax")}`), r.join("; "))
  }
  function Wk(e) {
    try {
      return decodeURIComponent(e)
    } catch {
      return e
    }
  }
  class gl {
    #t = new Map()
    #e = new Map()
    constructor(e = "") {
      if (typeof e === "string") {
        for (let t of e.split(";")) {
          let n = t.indexOf("=")
          if (n === -1) continue
          let r = t.slice(0, n).trim()
          if (r && !this.#t.has(r)) this.#t.set(r, Wk(t.slice(n + 1).trim()))
        }
        return
      }
      for (let [t, n] of Array.isArray(e) ? e : Object.entries(e)) this.#t.set(t, n)
    }
    get size() {
      return this.#t.size
    }
    get(e) {
      return this.#t.get(e) ?? null
    }
    has(e) {
      return this.#t.has(e)
    }
    set(e, t, n) {
      let r = typeof e === "string" ? { ...n, name: e, value: t } : e
      ;(this.#t.set(r.name, r.value ?? ""), this.#e.set(r.name, ml(r)))
    }
    delete(e) {
      let t = typeof e === "string" ? { name: e } : e
      ;(this.#t.delete(t.name), this.#e.set(t.name, ml({ ...t, value: "", expires: 0 })))
    }
    toSetCookieHeaders() {
      return [...this.#e.values()]
    }
    toJSON() {
      return Object.fromEntries(this.#t)
    }
    entries() {
      return this.#t.entries()
    }
    keys() {
      return this.#t.keys()
    }
    values() {
      return this.#t.values()
    }
    forEach(e) {
      for (let [t, n] of this.#t) e(n, t, this)
    }
    [Symbol.iterator]() {
      return this.#t.entries()
    }
  }
  var Jk = 0xcbf29ce484222325n,
    Gk = 0x100000001b3n
  function zk(e) {
    let t =
        typeof e === "string"
          ? new TextEncoder().encode(e)
          : ArrayBuffer.isView(e)
            ? new Uint8Array(e.buffer, e.byteOffset, e.byteLength)
            : new Uint8Array(e),
      n = Jk
    for (let r of t) n = BigInt.asUintN(64, (n ^ BigInt(r)) * Gk)
    return n
  }
  function yl(e) {
    throw Error(
      `${e} needs the Bun runtime, so it does not run in the playground. Export the app instead (\`export default app\`): the playground calls \`app.fetch()\` for you. Download the project to run it with Bun.`,
    )
  }
  var kl = {
    CookieMap: gl,
    hash: { xxHash3: zk },
    serve: () => yl("Bun.serve() / .listen()"),
    file: () => yl("Bun.file()"),
  }
  var ji = globalThis
  ji.Bun ??= kl
  ji.process ??= { env: {}, on() {}, exit() {} }
  ji.Buffer ??= { from: (e) => new TextEncoder().encode(e) }
  var Xk = globalThis.crypto
  Xk.timingSafeEqual ??= (e, t) => {
    if (e.byteLength !== t.byteLength) throw RangeError("Inputs must have the same byte length")
    let n = 0
    for (let r = 0; r < e.byteLength; r++) n |= e[r] ^ t[r]
    return n === 0
  }
  class j extends Error {
    status
    code
    why
    fix
    links
    details
    constructor(e) {
      if (
        (super(e.message, { cause: e.cause }),
        (this.name = "BunnyError"),
        (this.status = e.status ?? 500),
        e.code !== void 0)
      )
        this.code = e.code
      if (e.why !== void 0) this.why = e.why
      if (e.fix !== void 0) this.fix = e.fix
      if (e.links !== void 0) this.links = e.links
      if (e.details !== void 0) this.details = e.details
    }
    toJSON() {
      let e = { status: this.status, message: this.message }
      if (this.code) e.code = this.code
      if (this.why) e.why = this.why
      if (this.fix) e.fix = this.fix
      if (this.links) e.links = this.links
      if (this.details) e.details = this.details
      return { error: e }
    }
  }
  function xl(e) {
    return new j(e)
  }
  function zn(e) {
    if (e instanceof j) return e
    return new j({
      status: 500,
      code: "internal_error",
      message: "Internal Server Error",
      fix: "Check the server logs for the original error.",
      cause: e,
    })
  }
  var Je = 1048576,
    Bt = 64,
    ft = Object.freeze({
      "x-content-type-options": "nosniff",
      "x-frame-options": "DENY",
      "referrer-policy": "strict-origin-when-cross-origin",
      "cross-origin-opener-policy": "same-origin",
      "cross-origin-resource-policy": "same-origin",
      "permissions-policy": "camera=(), microphone=(), geolocation=(), interest-cohort=()",
    }),
    vl = Object.freeze(["server"]),
    ns = "construct".concat("or"),
    Rl = Object.freeze(["__proto__", ns, "prototype"]),
    Qe = {
      headers: !0,
      bodyLimitBytes: Je,
      rejectProtoKeys: !0,
      maxJsonDepth: Bt,
      serverHeader: !1,
      rejectMethodOverride: !0,
      requestTimeoutMs: 3e4,
      hstsEnv: "production",
    },
    Sl = {
      headers: !1,
      bodyLimitBytes: Je,
      rejectProtoKeys: !0,
      maxJsonDepth: Bt,
      serverHeader: !1,
      rejectMethodOverride: !1,
      requestTimeoutMs: 0,
      hstsEnv: !1,
    }
  function _l(e) {
    if (e.has("x-http-method-override")) return "x-http-method-override"
    if (e.has("x-method-override")) return "x-method-override"
    if (e.has("x-http-method")) return "x-http-method"
    return null
  }
  var bl = Object.entries(ft)
  function wl(e, t, n, r) {
    for (let o = 0; o < bl.length; o++) {
      let i = bl[o]
      if (!e.has(i[0])) e.set(i[0], i[1])
    }
    if (t && n !== !1 && !e.has("strict-transport-security"))
      e.set("strict-transport-security", "max-age=15552000; includeSubDomains")
    if ((e.delete("server"), r))
      for (let o in r) {
        let i = o.toLowerCase()
        if (i === "server") continue
        let a = r[o]
        if (a !== void 0) e.set(i, a)
      }
  }
  function Hi(e, t, n, r) {
    let o = e.headers
    try {
      return (wl(o, t, n, r), e)
    } catch {
      let i = new Headers(o)
      return (
        wl(i, t, n, r),
        new Response(e.body, { status: e.status, statusText: e.statusText, headers: i })
      )
    }
  }
  function rs(e, t) {
    return Hi(e, t.https, t.emitHsts, t.overrides)
  }
  function Kt(e) {
    let t = e.length
    return t === 9 ? e === "__proto__" || e === "prototype" : t === 11 && e === ns
  }
  function Nt(e, t) {
    if (Xt(e, t ?? null)) Xt(e, [])
  }
  function Xt(e, t) {
    if (e === null || typeof e !== "object") return !1
    if (Array.isArray(e)) {
      for (let r = 0; r < e.length; r++) {
        let o = e[r]
        if (o === null || typeof o !== "object") continue
        if (t !== null) (t.push(String(r)), Xt(o, t), t.pop())
        else if (Xt(o, null)) return !0
      }
      return !1
    }
    let n = e
    for (let r in n) {
      if (!Object.hasOwn(n, r)) continue
      if (Kt(r)) {
        if (t !== null) throw new Ae(r, t.slice())
        return !0
      }
      let o = n[r]
      if (o === null || typeof o !== "object") continue
      if (t !== null) (t.push(r), Xt(o, t), t.pop())
      else if (Xt(o, null)) return !0
    }
    return !1
  }
  class Ae extends Error {
    key
    path
    constructor(e, t) {
      ;(super(`Refusing body containing dangerous key "${e}" at ${t.join(".") || "(root)"}`),
        (this.name = "PrototypePollutionError"),
        (this.key = e),
        (this.path = t))
    }
  }
  function es(e) {
    return new j({
      status: 400,
      code: "json_too_deep",
      message: `JSON nesting exceeds the maximum depth of ${e}.`,
      why: "Deeply nested JSON payloads can exhaust the call stack or CPU.",
      fix: "Flatten the payload, or raise `security.maxJsonDepth` if deeper nesting is expected.",
    })
  }
  function Xn(e, t) {
    if (t <= 0 || e.length <= t * 2) return
    let n = 0,
      r = !1,
      o = !1
    for (let i = 0; i < e.length; i++) {
      let a = e.charCodeAt(i)
      if (r) {
        if (o) o = !1
        else if (a === 92) o = !0
        else if (a === 34) r = !1
        continue
      }
      if (a === 34) r = !0
      else if (a === 123 || a === 91) {
        if (++n > t) throw es(t)
      } else if ((a === 125 || a === 93) && n > 0) n--
    }
  }
  function ss(e, t) {
    if (t <= 0 || e === null || typeof e !== "object") return
    if (ts(e, t)) throw es(t)
  }
  function Tl(e, t, n) {
    if (e === null || typeof e !== "object") return
    if (t <= 0) {
      if (n) Nt(e)
      return
    }
    if (!n) {
      if (ts(e, t)) throw es(t)
      return
    }
    let r = Fi(e, t)
    if (r === "too_deep") throw es(t)
    if (r === "proto_key") Xt(e, [])
  }
  function Fi(e, t) {
    if (e === null || typeof e !== "object") return "ok"
    if (t <= 0) return "too_deep"
    let n = t - 1
    if (Array.isArray(e)) {
      for (let o = 0; o < e.length; o++) {
        let i = e[o]
        if (i !== null && typeof i === "object") {
          let a = Fi(i, n)
          if (a !== "ok") return a
        }
      }
      return "ok"
    }
    let r = e
    for (let o in r) {
      if (!Object.hasOwn(r, o)) continue
      if (Kt(o)) return "proto_key"
      let i = r[o]
      if (i !== null && typeof i === "object") {
        let a = Fi(i, n)
        if (a !== "ok") return a
      }
    }
    return "ok"
  }
  function ts(e, t) {
    if (e === null || typeof e !== "object") return !1
    if (t <= 0) return !0
    let n = t - 1
    if (Array.isArray(e)) {
      for (let o = 0; o < e.length; o++) {
        let i = e[o]
        if (i !== null && typeof i === "object" && ts(i, n)) return !0
      }
      return !1
    }
    let r = e
    for (let o in r) {
      let i = r[o]
      if (i !== null && typeof i === "object" && ts(i, n)) return !0
    }
    return !1
  }
  function Ye(e) {
    return "build" in e ? e.build() : e
  }
  function Dt(e) {
    return e
  }
  function os(e) {
    let t = Ye(e),
      n = t.config.security?.bodyLimitBytes ?? Je
    for (let r of t.routeList) n = Math.max(n, r.meta.bodyLimitBytes ?? 0)
    return n
  }
  var Kk = null,
    $i = (e) => (Kk ??= new TextEncoder()).encode(e),
    Qk = null,
    Yk = null,
    Zk = null,
    is = null,
    ex = null,
    tx = null,
    nx = null,
    rx = {},
    sx = { status: 204 },
    El = { status: 404 }
  function Vi() {
    return (Qk ??= new Headers(ft))
  }
  var Il = (e) => {
    let t = new Headers(ft)
    return (t.set("content-type", e), t)
  }
  function Qt() {
    return (Yk ??= Il("application/json; charset=utf-8"))
  }
  function as() {
    return (Zk ??= Il("text/plain; charset=utf-8"))
  }
  function Qn() {
    return (ex ??= { headers: Qt() })
  }
  function us() {
    return (tx ??= { headers: as() })
  }
  function Al() {
    return (nx ??= { status: 204, headers: Vi() })
  }
  function ls(e) {
    return e === 200 ? Qn() : (rx[e] ??= { status: e, headers: Qt() })
  }
  var Ui = null
  function Pl(e) {
    if (e === Ui) return ((Ui = null), !0)
    return !1
  }
  function Te(e) {
    return ((Ui = e), e)
  }
  function Cl(e, t) {
    if (!t && e !== null && e !== void 0) return Te(Response.json(e, Qn()))
    return Me(200, e, t)
  }
  function Ol(e, t) {
    return Me(201, e, t)
  }
  function Bl(e, t) {
    return Me(202, e, t)
  }
  function Nl(e) {
    if (!e) return Te(new Response(null, Al()))
    let t = Kn(Vi(), e.headers)
    return Te(new Response(null, { ...e, status: 204, headers: t }))
  }
  function Dl(e, t = 302) {
    if (/[\r\n\0]/.test(e))
      throw new j({
        status: 400,
        code: "invalid_redirect",
        message: "Redirect location must not contain control characters.",
        why: "CR, LF, or NUL bytes in Location headers enable HTTP response splitting / header injection.",
        fix: "Validate redirect targets against an allow-list and strip line breaks before calling redirect().",
      })
    return new Response(null, { status: t, headers: { location: e } })
  }
  function Ll(e, t) {
    return Me(400, e ?? null, t)
  }
  function Ml(e, t) {
    return Me(401, e ?? null, t)
  }
  function jl(e, t) {
    return Me(403, e ?? null, t)
  }
  function Fl(e, t) {
    return Me(404, e ?? null, t)
  }
  function Hl(e, t) {
    return Me(409, e ?? null, t)
  }
  function ql(e, t) {
    return Me(422, e ?? null, t)
  }
  function $l(e, t) {
    return Me(429, e ?? null, t)
  }
  function Ul(e, t) {
    if (!t) return Te(new Response(e, us()))
    let n = Kn(as(), t.headers)
    return Te(new Response(e, { ...t, status: t.status ?? 200, headers: n }))
  }
  function Vl(e, t) {
    if (is === null) {
      let r = new Headers(ft)
      ;(r.set("content-type", "text/html; charset=utf-8"), (is = { headers: r }))
    }
    if (!t) return Te(new Response(e, is))
    let n = Kn(is.headers, t.headers)
    return Te(new Response(e, { ...t, status: t.status ?? 200, headers: n }))
  }
  var qi = 1024
  function Wl(e, t = {}) {
    let { keepAliveMs: n = 5e3, ...r } = t,
      o = (p) => p.replace(/[\r\n\0]/g, ""),
      i = (p) => {
        let f = ""
        if (p.retry !== void 0 && Number.isFinite(p.retry))
          f += `retry: ${Math.max(0, Math.trunc(p.retry))}
`
        if (p.id)
          f += `id: ${o(p.id)}
`
        if (p.event)
          f += `event: ${o(p.event)}
`
        for (let h of p.data.split(/\r\n|\r|\n/))
          f += `data: ${h}
`
        return $i(`${f}
`)
      },
      a =
        n > 0
          ? {
              ms: n,
              bytes: $i(`: ping

`),
            }
          : null,
      l = Gl(e, i, a),
      c = new Headers(r.headers)
    if (!c.has("content-type")) c.set("content-type", "text/event-stream")
    if (!c.has("cache-control")) c.set("cache-control", "no-cache, no-transform")
    if (!c.has("x-accel-buffering")) c.set("x-accel-buffering", "no")
    return new Response(l, { ...r, status: r.status ?? 200, headers: c })
  }
  function Jl(e, t) {
    return new Response(
      Gl(e, (r) => (typeof r === "string" ? $i(r) : r), null),
      { ...t, status: t?.status ?? 200 },
    )
  }
  function Gl(e, t, n) {
    let r = e[Symbol.asyncIterator](),
      o = !1,
      i = !1,
      a = null,
      l = null,
      c = () => {
        if (l !== null) clearInterval(l)
        l = null
      },
      p = () => {
        Promise.resolve(r.return?.()).catch(() => {})
      }
    return new ReadableStream(
      {
        async pull(f) {
          do {
            if (a !== null) {
              if (f.desiredSize !== qi) return
              throw a.error
            }
            if (n && l === null)
              l = setInterval(() => {
                if (!i) c()
                else if (f.desiredSize === qi) f.enqueue(n.bytes)
              }, n.ms)
            let h
            i = !0
            try {
              h = await r.next()
            } catch (g) {
              ;(c(), (a = { error: g }))
              continue
            } finally {
              i = !1
            }
            if (o) return
            if (h.done) {
              ;(c(), f.close())
              return
            }
            let y
            try {
              y = t(h.value)
            } catch (g) {
              ;(c(), p(), (a = { error: g }))
              continue
            }
            f.enqueue(y)
          } while ((f.desiredSize ?? 0) > 0)
        },
        cancel() {
          ;((o = !0), c(), p())
        },
      },
      { highWaterMark: qi, size: (f) => f?.byteLength ?? 0 },
    )
  }
  function Me(e, t, n) {
    if (t === null || t === void 0) {
      let o = Kn(Vi(), n?.headers)
      return Te(new Response(null, { ...n, status: e, headers: o }))
    }
    if (!n) return Te(Response.json(t, ls(e)))
    let r = Kn(Qt(), n.headers)
    return Te(Response.json(t, { ...n, status: e, headers: r }))
  }
  function Yt(e, t) {
    if (
      (e.forEach((n, r) => {
        if (r !== "server" && r !== "set-cookie") t.set(r, n)
      }),
      e.has("set-cookie"))
    ) {
      let n = e.getSetCookie?.()
      if (n !== void 0) for (let r = 0; r < n.length; r++) t.append("set-cookie", n[r])
    }
  }
  function Kn(e, t) {
    let n = new Headers(e)
    if (t === void 0) return n
    if (Array.isArray(t)) {
      for (let r = 0; r < t.length; r++) {
        let o = t[r],
          i = o[0]
        if (i.length === 6 && i.toLowerCase() === "server") continue
        if (i.toLowerCase() === "set-cookie") n.append(i, o[1])
        else n.set(i, o[1])
      }
      return n
    }
    if (t instanceof Headers) return (Yt(t, n), n)
    for (let r in t) {
      if (!Object.hasOwn(t, r)) continue
      let o = r.toLowerCase()
      if (o === "server") continue
      let i = t[r]
      if (i === void 0) continue
      if (o === "set-cookie") n.append(o, i)
      else n.set(r, i)
    }
    return n
  }
  var ox = Object.prototype
  function Yn(e) {
    if (Object.getPrototypeOf(e) !== ox) return !1
    let t = e
    return t.then === void 0 && t.stream === void 0
  }
  function dt(e, t = !0) {
    if (typeof e === "string") return t ? Te(new Response(e, us())) : new Response(e)
    if (e === void 0 || e === null) return t ? Te(new Response(null, Al())) : new Response(null, sx)
    if (typeof e === "object") {
      if (e instanceof Response) return e
      if (!Array.isArray(e) && !Yn(e)) {
        if (e instanceof ReadableStream) return new Response(e, { status: 200 })
        if (typeof e.stream === "function") {
          let n = e
          if (n instanceof Blob) return new Response(n, { status: 200 })
          let r = new Headers()
          if (n.type) r.set("content-type", n.type)
          if (typeof n.size === "number") r.set("content-length", String(n.size))
          return new Response(n.stream(), { status: 200, headers: r })
        }
      }
    }
    return t ? Te(Response.json(e, Qn())) : Response.json(e)
  }
  function Zn(e) {
    return Te(Response.json(e.toJSON(), ls(e.status)))
  }
  var Zt = (e) => e.charCodeAt(4) === 115 && e.startsWith("https:")
  function tr(e, t) {
    let n = e.charCodeAt(4) === 58 ? 7 : e.charCodeAt(5) === 58 ? 8 : -1
    if (n < 0) {
      let a = e.indexOf("://")
      if (a < 0) return "/"
      n = a + 3
    }
    let r = e.indexOf("/", n)
    if (r < 0) return "/"
    let o = e.indexOf("#", r),
      i = t < 0 ? o : o < 0 || t < o ? t : o
    return i < 0 ? e.slice(r) : e.slice(r, i)
  }
  function zl(e) {
    return tr(e.url, e.url.indexOf("?"))
  }
  function cs(e, t) {
    let n = {},
      r = t ?? e.indexOf("?"),
      o = e.length
    if (r < 0 || r + 1 >= o) return n
    let i = r + 1,
      a = -1,
      l = i
    for (; l < o; l++) {
      let c = e.charCodeAt(l)
      if (c === 38) {
        if (a >= 0) er(n, e.slice(i, a), e.slice(a + 1, l))
        else if (l > i) er(n, e.slice(i, l), "")
        ;((i = l + 1), (a = -1))
      } else if (c === 61 && a < 0) a = l
      else if (c === 37 || c === 43) {
        let p = e.indexOf("#", r),
          f = {}
        return (
          new URLSearchParams(e.slice(r + 1, p < 0 ? o : p)).forEach((h, y) => er(f, y, h)),
          f
        )
      } else if (c === 35) break
    }
    if (a >= 0) er(n, e.slice(i, a), e.slice(a + 1, l))
    else if (l > i) er(n, e.slice(i, l), "")
    return n
  }
  function er(e, t, n) {
    if (Kt(t)) return
    let r = e[t]
    if (r === void 0 || !Object.hasOwn(e, t)) e[t] = n
    else if (typeof r === "string") e[t] = [r, n]
    else r.push(n)
  }
  function Xl(e, t, n) {
    let r = t + 1,
      o = e.indexOf("#", r),
      i = o < 0 ? e.length : o,
      a = e.indexOf("%", r)
    if (a >= 0 && a < i) return new URLSearchParams(e.slice(r, i)).has(n)
    while ((r = e.indexOf(n, r)) >= 0 && r < i) {
      let l = r + n.length
      if (
        (r === t + 1 || e.charCodeAt(r - 1) === 38) &&
        (l === i || e.charCodeAt(l) === 61 || e.charCodeAt(l) === 38)
      )
        return !0
      r = l
    }
    return !1
  }
  var Kl = {},
    fs = 0,
    Yl = null
  function Zl() {
    return fs > 0
  }
  function ec(e) {
    return fs > 0 ? Yl?.get(e) : void 0
  }
  async function tc(e, t, n) {
    let r = (Yl ??= new WeakMap())
    ;(r.set(e, t), fs++)
    try {
      return await n()
    } finally {
      ;(r.delete(e), fs--)
    }
  }
  function ps(e, t, n) {
    if (t !== null) Yt(t, e)
    if (n) for (let r = 0; r < n.length; r++) e.append("set-cookie", n[r])
  }
  function Ql(e) {
    if (e.cookies === null) return
    let t = e.cookies.toSetCookieHeaders()
    return ((e.cookies = null), t.length > 0 ? t : void 0)
  }
  class xe {
    req
    params
    body
    #t
    #e
    #n = Kl
    #r = null
    constructor(e, t, n, r, o) {
      ;((this.req = e), (this.params = t), (this.body = r), (this.#t = n), (this.#e = o ?? null))
    }
    #s() {
      let e = this.#r
      if (e !== null && !(e instanceof Headers)) return e
      let t = { url: null, headers: void 0, hasHeaders: !1, responseHeaders: e, cookies: null }
      return ((this.#r = t), t)
    }
    setParsedQuery(e) {
      this.#n = e
    }
    setParsedHeaders(e) {
      let t = this.#s()
      ;((t.headers = e), (t.hasHeaders = !0))
    }
    get ctx() {
      return (this.#e ??= { ...this.#t })
    }
    get url() {
      let e = this.#s()
      return (e.url ??= new URL(this.req.url))
    }
    get query() {
      if (this.#n === Kl) this.#n = cs(this.req.url)
      return this.#n
    }
    get headers() {
      let e = this.#s()
      if (!e.hasHeaders) {
        let t = {}
        ;(this.req.headers.forEach((n, r) => {
          t[r] = n
        }),
          (e.headers = t),
          (e.hasHeaders = !0))
      }
      return e.headers
    }
    get responseHeaders() {
      let e = this.#r
      if (e === null) {
        let t = new Headers()
        return ((this.#r = t), t)
      }
      if (e instanceof Headers) return e
      return (e.responseHeaders ??= new Headers())
    }
    get cookies() {
      return () => {
        let e = this.#s()
        return (e.cookies ??= new Bun.CookieMap(this.req.headers.get("cookie") ?? ""))
      }
    }
    get hasResponseSideEffects() {
      let e = this.#r
      if (e === null) return !1
      return e instanceof Headers || e.responseHeaders !== null || e.cookies !== null
    }
    clearResponseSideEffects() {
      let e = this.#r
      if (e === null) return
      if (e instanceof Headers) {
        this.#r = null
        return
      }
      ;((e.responseHeaders = null), (e.cookies = null))
    }
    takeHeadersForResponse(e, t) {
      let n = this.#r
      if (n === null) return null
      let r = n instanceof Headers ? ((this.#r = null), n) : n.responseHeaders,
        o = n instanceof Headers ? void 0 : Ql(n)
      if (r === null && o === void 0) return null
      if (!(n instanceof Headers)) n.responseHeaders = null
      if (e !== void 0) {
        let a = new Headers(e)
        return (ps(a, r, o), a)
      }
      let i = r ?? new Headers()
      if ((i.delete("server"), t !== void 0 && !i.has("content-type"))) i.set("content-type", t)
      if (o !== void 0) ps(i, null, o)
      return i
    }
    applyResponseSideEffects(e) {
      let t = this.#r
      if (t === null) return e
      let n = t instanceof Headers ? ((this.#r = null), t) : t.responseHeaders,
        r = t instanceof Headers ? void 0 : Ql(t)
      if (n === null && r === void 0) return e
      if (!(t instanceof Headers)) t.responseHeaders = null
      try {
        return (ps(e.headers, n, r), e)
      } catch {
        let o = new Headers(e.headers)
        return (
          ps(o, n, r),
          new Response(e.body, { status: e.status, statusText: e.statusText, headers: o })
        )
      }
    }
  }
  var Ze = (e) => (e.path ? e.path.map((t) => String(typeof t === "object" ? t.key : t)) : []),
    U = (e) =>
      e !== null &&
      (typeof e === "object" || typeof e === "function") &&
      typeof e.then === "function",
    bn = (e) => {
      if (e.issues?.length) throw new Pe(e.issues)
      return e.value
    }
  function Lt(e, t) {
    let n = e["~standard"].validate(t)
    return U(n) ? Promise.resolve(n).then(bn) : bn(n)
  }
  async function nc(e, t) {
    let n = await e.validate(t)
    if (!n.issues?.length) return bn(n)
    let r = { ...t },
      o = !1
    for (let a of n.issues) {
      let l = Ze(a)[0]
      if (l !== void 0 && Object.hasOwn(t, l) && typeof t[l] === "string")
        ((r[l] = [t[l]]), (o = !0))
    }
    if (!o) return bn(n)
    let i = await e.validate(r)
    return bn(i.issues?.length ? n : i)
  }
  async function rc(e, t) {
    return bn(await e["~standard"].validate(t))
  }
  function sc(e) {
    let t = e?.["~standard"]
    return t?.version === 1 && typeof t.validate === "function"
  }
  class Pe extends Error {
    issues
    constructor(e) {
      ;(super(e.map((t) => `${Ze(t).join(".") || "(root)"}: ${t.message}`).join("; ")),
        (this.name = "SchemaValidationError"),
        (this.issues = e))
    }
  }
  var tn = null,
    en = null,
    ac = (e) => {
      e.unref?.()
    }
  function uc(e) {
    if (e.prev) e.prev.next = e.next
    else tn = e.next
    if (e.next) e.next.prev = e.prev
    e.prev = e.next = null
  }
  function ix() {
    if (en !== null) return
    ;((en = setInterval(() => {
      let e = Date.now()
      for (let t = tn; t !== null;) {
        let n = t.next
        if (e >= t.deadline) ((t.done = !0), uc(t), t.expire(ds(t.ms)))
        t = n
      }
      if (tn === null && en !== null) (clearInterval(en), (en = null))
    }, 500)),
      ac(en))
  }
  function ds(e) {
    return new j({
      status: 504,
      code: "request_timeout",
      message: `Handler exceeded ${e}ms timeout.`,
    })
  }
  function oc(e) {
    if (e.done) return !1
    return ((e.done = !0), uc(e), !0)
  }
  function lc(e, t, n, r) {
    if (t < 1e3) {
      let i = !1,
        a = setTimeout(() => {
          if (i) return
          ;((i = !0), r(ds(t)))
        }, t)
      ac(a)
      let l = () => {
        if (i) return !1
        return ((i = !0), clearTimeout(a), !0)
      }
      Promise.resolve(e).then(
        (c) => {
          if (l()) n(c)
        },
        (c) => {
          if (l()) r(c)
        },
      )
      return
    }
    let o = { deadline: Date.now() + t, ms: t, expire: r, prev: null, next: tn, done: !1 }
    if (tn) tn.prev = o
    if (((tn = o), en === null)) ix()
    Promise.resolve(e).then(
      (i) => {
        if (oc(o)) n(i)
      },
      (i) => {
        if (oc(o)) r(i)
      },
    )
  }
  function hs(e, t) {
    return new Promise((n, r) => lc(e, t, n, r))
  }
  function ic(e, t, n, r) {
    try {
      n(t(e))
    } catch (o) {
      r(o)
    }
  }
  function cc(e, t, n, r) {
    if (t <= 0)
      return Promise.resolve(e).then((o) => {
        try {
          return n(o)
        } catch (i) {
          return r(i)
        }
      }, r)
    return new Promise((o, i) =>
      lc(
        e,
        t,
        (a) => {
          try {
            o(n(a))
          } catch (l) {
            ic(l, r, o, i)
          }
        },
        (a) => ic(a, r, o, i),
      ),
    )
  }
  function dc(e, t, n) {
    return {
      useHeaders: e.headers,
      rejectMethodOverride: e.rejectMethodOverride,
      hstsEnv: e.hstsEnv,
      rejectProtoKeys: e.rejectProtoKeys,
      maxJsonDepth: e.maxJsonDepth,
      checkUrl: e.rejectMethodOverride || (e.headers && e.hstsEnv !== !1),
      hooks: t,
      formatError: n,
    }
  }
  var nr = (e) => e !== "GET" && e !== "HEAD" && e !== "OPTIONS"
  function hc(e, t) {
    let n = e.meta.rawBody === !0,
      r = nr(e.method) || n ? (e.capabilities?.body ?? null) : null
    if (n && e.body !== void 0)
      throw Error(
        `bunny: ${e.method} ${e.path} has both \`rawBody\` and a body schema; remove one.`,
      )
    if (n && r === null)
      throw Error(
        `bunny: ${e.method} ${e.path} sets \`rawBody\` but has no body reader to apply its limit; declare it as \`app.verb(path, { rawBody: true }, handler)\`.`,
      )
    return {
      route: e,
      method: e.method,
      path: e.path,
      handler: e.handler,
      body: r,
      hasInput: !!(e.params || e.query || e.body || e.headers || r),
      hasMiddleware: (e.middlewareTags?.length ?? 0) > 0,
      timeoutMs: typeof e.meta.timeoutMs === "number" ? e.meta.timeoutMs : t.requestTimeoutMs,
      bodyLimitBytes: e.meta.bodyLimitBytes ?? t.bodyLimitBytes,
      rawBody: n,
      headers: e.meta.headers ?? null,
    }
  }
  function pc(e, t, n, r, o) {
    let i = ht(dt(e, n.useHeaders), t, n, r.headers, r.hasMiddleware)
    return o !== void 0 ? o.applyResponseSideEffects(i) : i
  }
  function Mt(e, t, n, r, o, i) {
    let a = n.useHeaders
    if (!t && r.headers === null && !r.hasMiddleware) {
      let l = i !== void 0 && i.hasResponseSideEffects
      if (typeof e === "string") {
        if (l) {
          let c = i.takeHeadersForResponse(a ? as() : void 0, "text/plain; charset=utf-8")
          if (c !== null) return new Response(e, { headers: c })
        }
        return a ? new Response(e, us()) : new Response(e)
      }
      if (e !== null && typeof e === "object" && Yn(e)) {
        if (l) {
          let c = i.takeHeadersForResponse(a ? Qt() : void 0)
          if (c !== null) return Response.json(e, { headers: c })
        }
        return a ? Response.json(e, Qn()) : Response.json(e)
      }
    }
    return U(e)
      ? cc(
          e,
          r.timeoutMs,
          (l) => pc(l, t, n, r, i),
          (l) => he(l, t, n, !1, o),
        )
      : pc(e, t, n, r, i)
  }
  function fc(e, t) {
    let n = ec(t)
    if (n !== void 0) Object.assign(e, n)
    return Dt(e)
  }
  async function mc(e, t, n, r, o, i) {
    let { hooks: a } = e,
      l
    try {
      let c = { ...i.staticCtx }
      for (let h of a.derive) {
        let y = await h({ ctx: Dt(c), env: i.env, req: r })
        if (y && typeof y === "object") Object.assign(c, y)
      }
      l = fc(c, r)
      for (let h of a.before) await h({ req: r, ctx: l, route: t.route })
      let p = ax(e, t, n, r, l),
        f = t.timeoutMs > 0 ? await hs(p, t.timeoutMs) : await p
      for (let h of a.after) await h({ req: r, ctx: l, res: f, route: t.route })
      return ht(f, o, e, t.headers, t.hasMiddleware || a.after.length > 0)
    } catch (c) {
      if (a.onError.length > 0) {
        l ??= fc({ ...i.staticCtx }, r)
        for (let p of a.onError)
          try {
            await p({ req: r, ctx: l, error: c, route: t.route })
          } catch (f) {
            console.error("bunny: onError hook failed", f)
          }
      }
      return he(c, o, e, a.reportsErrors, r)
    }
  }
  async function ax(e, t, n, r, o) {
    let i = t.route,
      a = i.params ? await Lt(i.params, n) : n,
      l = t.rawBody && t.body !== null ? t.body.limitReq(r, t.bodyLimitBytes) : r,
      c = new xe(l, a, o, void 0, o)
    if (i.query) c.setParsedQuery(await nc(i.query["~standard"], cs(r.url)))
    if (!t.rawBody && t.body !== null) {
      let p = await t.body.parseBody(r, {
        maxBytes: t.bodyLimitBytes,
        rejectProtoKeys: e.rejectProtoKeys,
        maxJsonDepth: e.maxJsonDepth,
        coerceFormData: i.body !== void 0,
      })
      c.body = i.body ? await Lt(i.body, p) : p
    }
    if (i.headers) {
      let p = {}
      ;(r.headers.forEach((f, h) => {
        p[h] = f
      }),
        c.setParsedHeaders(await Lt(i.headers, p)))
    }
    return c.applyResponseSideEffects(dt(await t.handler(c), e.useHeaders))
  }
  function ht(e, t, n, r = null, o = !0) {
    if (!n.useHeaders) return e
    if (!o && r === null && !t && Pl(e)) return e
    let i = t && n.hstsEnv !== !1 && n.hstsEnv === "production",
      a = e.headers
    if (r === null && !i && !a.has("server") && a.has("x-content-type-options")) return e
    return Hi(e, t, i, r ?? void 0)
  }
  var ux = "Request body exceeded maxRequestBodySize"
  function Wi(e, t, n, r) {
    if (t.formatError === void 0) return r ? Zn(e) : Response.json(e.toJSON(), { status: e.status })
    try {
      return t.formatError(e, n)
    } catch (o) {
      return (console.error("bunny: formatError failed", o), Zn(zn(o)))
    }
  }
  function he(e, t, n, r = !1, o) {
    let i
    if (e instanceof j) i = e
    else if (e instanceof Pe)
      i = new j({
        status: 400,
        code: "validation_failed",
        message: "Request failed validation.",
        details: { issues: e.issues.map((a) => ({ path: Ze(a), message: a.message })) },
      })
    else if (e instanceof Error && e.message === ux)
      i = new j({
        status: 413,
        code: "body_too_large",
        message: "Request body exceeds the server's limit.",
      })
    else if (((i = zn(e)), !r)) console.error("bunny: unhandled error", e)
    return ht(Wi(i, n, o, n.useHeaders), t, n, null, n.formatError !== void 0)
  }
  function yc(e, t, n, r) {
    let o = he(
      new j({ status: 503, code: "service_unavailable", message: "Service unavailable." }),
      e,
      t,
      !0,
      n,
    )
    return (o.headers.set("retry-after", String(Math.max(1, Math.ceil((r - Date.now()) / 1e3)))), o)
  }
  function nn(e, t, n, r, o, i = e.headers) {
    let a = _l(i) ?? (n >= 0 && Xl(t, n, "_method") ? "_method" : null)
    if (a === null) return null
    return ht(
      Wi(
        new j({
          status: 400,
          code: "method_override_rejected",
          message: `BunnyTS refuses to honor method override via '${a}'.`,
        }),
        o,
        e,
        !1,
      ),
      r,
      o,
    )
  }
  function Ji(e, t, n, r, o, i) {
    if (n !== null && e === "OPTIONS")
      return ht(new Response(null, { status: 204, headers: { allow: n } }), r, o)
    let a = n === null ? `No route for ${e} ${t}` : ""
    if (n === null && o.formatError === void 0) {
      let p = { error: { status: 404, message: a } }
      if (!o.useHeaders) return Response.json(p, El)
      let f = Response.json(p, ls(404))
      return r ? ht(f, !0, o, null, !1) : f
    }
    let l =
        n === null
          ? new j({
              status: 404,
              ...(o.formatError !== void 0 && { code: "not_found" }),
              message: a,
            })
          : new j({
              status: 405,
              code: "method_not_allowed",
              message: `${e} is not supported for ${t}. Allowed: ${n}.`,
            }),
      c = Wi(l, o, i, !1)
    if (n !== null && !c.headers.has("allow")) c.headers.set("allow", n)
    return ht(c, r, o)
  }
  var lx = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    cx = new Set(),
    xc = /^:([A-Za-z_]\w*)$/,
    px = /:([A-Za-z_]\w*)|[^:]+/g,
    je = Object.freeze(Object.create(null)),
    ys = (e, t) =>
      !e
        ? null
        : t === "*"
          ? (Object.values(e).find((n) => n !== void 0) ?? null)
          : (e[t] ?? (t === "HEAD" ? (e.GET ?? null) : null)),
    rr = () => ({ statics: null, param: null, mixed: null, wild: null, slots: null }),
    sr = !1,
    bc = () => sr
  class zi {
    #t = rr()
    #e = new Map()
    #n = !1
    add(e) {
      let t = !0,
        n = this.#t
      for (let o of Qi(e.path)) {
        if (o.charCodeAt(0) === 42) {
          ;((t = !1), (n = n.wild ??= rr()))
          break
        }
        let i = Rc(o)
        if (i === null) {
          let p = (n.statics ??= new Map()),
            f = p.get(o)
          if (!f) p.set(o, (f = rr()))
          n = f
          continue
        }
        if (((t = !1), i.pure !== null)) {
          if (!n.param) n.param = { name: i.pure, node: rr() }
          else if (n.param.name !== i.pure)
            throw Error(
              `Route conflict: ${e.path} has param :${i.pure} but trie already uses :${n.param.name}`,
            )
          n = n.param.node
          continue
        }
        let a = (n.mixed ??= []),
          l = a.find((p) => p.pattern === o)
        if (l) {
          n = l.node
          continue
        }
        let c = rr()
        ;(a.push({
          pattern: o,
          regex: i.regex,
          names: i.names,
          literalChars: i.literalChars,
          node: c,
        }),
          a.sort((p, f) => f.literalChars - p.literalChars),
          (n = c))
      }
      let r = (n.slots ??= {})
      if (r[e.method] !== void 0) throw Error(`Duplicate route: ${e.method} ${e.path}`)
      if (((r[e.method] = e), t)) {
        let o = e.path,
          i = o === "" || o === "/" ? "/" : o.charCodeAt(0) === 47 ? o : `/${o}`,
          a = this.#e.get(i)
        if (!a) this.#e.set(i, (a = {}))
        a[e.method] = e
      } else this.#n = !0
    }
    matchStatic(e, t) {
      let n = this.#e.get(t)
      return n === void 0 ? void 0 : ys(n, e)
    }
    findDynamic(e, t) {
      return ((sr = !1), this.#n ? Gi(this.#t, t, e) : null)
    }
    allow(e) {
      if (!this.#e.has(e) && (!this.#n || Gi(this.#t, e, "*") === null)) return null
      let t = lx.filter((n) => this.find(n, e) !== null)
      if (t.length === 0) return null
      if (!t.includes("OPTIONS")) t.push("OPTIONS")
      return t.join(", ")
    }
    find(e, t) {
      let n = this.matchStatic(e, t)
      if (n !== void 0 && n !== null) return { route: n, params: je }
      return this.#n ? Gi(this.#t, t, e) : null
    }
    *all() {
      function* e(t) {
        if (t.slots) {
          for (let n of Object.values(t.slots)) if (n !== void 0) yield n
        }
        if (t.statics) for (let n of t.statics.values()) yield* e(n)
        if (t.param) yield* e(t.param.node)
        if (t.mixed) for (let n of t.mixed) yield* e(n.node)
        if (t.wild) yield* e(t.wild)
      }
      yield* e(this.#t)
    }
  }
  var Xi = (e) =>
      Qi(e).every((t) => t.charCodeAt(0) !== 42 && (t.indexOf(":") === -1 || xc.test(t))),
    gc = (e) =>
      Qi(e).map((t) => {
        if (t.charCodeAt(0) === 42) return { rank: 3, text: t, regex: null }
        let n = Rc(t)
        return n === null
          ? { rank: 0, text: t, regex: null }
          : n.pure !== null
            ? { rank: 2, text: t, regex: null }
            : { rank: 1, text: t, regex: n.regex }
      })
  function wc(e) {
    let t = [],
      n = []
    for (let i of e)
      if (!Xi(i)) t.push(gc(i))
      else if (Ki(i)) n.push(i)
    if (t.length === 0 || n.length === 0) return cx
    let r = new Map()
    for (let i of n) r.set(i, gc(i))
    let o = new Set()
    for (let i = 0; i < t.length; i++)
      for (let [a, l] of r) {
        if (!fx(t[i], l)) continue
        ;(r.delete(a), o.add(a), t.push(l))
      }
    return o
  }
  function fx(e, t) {
    let n = 0
    for (let r = 0; ; r++) {
      let o = e[r],
        i = t[r]
      if (!o && !i) return n < 0
      if (!o || !i) return !1
      if (n === 0) n = o.rank - i.rank
      if (o.rank === 3) return n < 0
      if (o.rank === 0 && i.rank === 0 && o.text !== i.text) return !1
      if (o.regex !== null && i.rank === 0 && !o.regex.test(i.text)) return !1
    }
  }
  var Ki = (e) => e.indexOf(":") !== -1
  function Qi(e) {
    let t = e.charCodeAt(0) === 47 ? e.slice(1) : e
    return t === "" ? [] : t.split("/")
  }
  function vc(e, t, n) {
    while (t < n && e.charCodeAt(t) !== 47) t++
    return t
  }
  function Gi(e, t, n) {
    let r = t.length,
      o = t.charCodeAt(0) === 47 ? 1 : 0,
      i = e,
      a = null
    if (o < r)
      while (o <= r) {
        let c = vc(t, o, r),
          p = t.slice(o, c),
          f = i.statics?.get(p),
          h = p !== "" ? i.param : null
        if (i.mixed !== null || i.wild !== null || (f !== void 0 && h !== null)) {
          let y = ms(i, t, r, o, n, (a ??= {}))
          return y === null ? null : { route: y, params: a }
        }
        if (f !== void 0) i = f
        else if (h !== null) (((a ??= {})[h.name] = wn(p)), (i = h.node))
        else return null
        o = c + 1
      }
    if (i.slots === null) return null
    sr = !0
    let l = ys(i.slots, n)
    return l === null ? null : { route: l, params: a ?? je }
  }
  function kc(e, t, n) {
    if (n === void 0) delete e[t]
    else e[t] = n
  }
  function ms(e, t, n, r, o, i) {
    if (r > n) {
      if (e.slots === null) return null
      return ((sr = !0), ys(e.slots, o))
    }
    let a = vc(t, r, n),
      l = t.slice(r, a),
      c = a + 1,
      p = e.statics?.get(l)
    if (p !== void 0) {
      let f = ms(p, t, n, c, o, i)
      if (f !== null) return f
    }
    if (e.mixed !== null)
      for (let f of e.mixed) {
        let h = f.regex.exec(l)
        if (h === null) continue
        let y = []
        for (let x = 0; x < f.names.length; x++) {
          let w = f.names[x]
          ;(y.push([w, Object.hasOwn(i, w) ? i[w] : void 0]),
            (i[w] = h[x + 1] === void 0 ? "" : wn(h[x + 1])))
        }
        let g = ms(f.node, t, n, c, o, i)
        if (g !== null) return g
        for (let [x, w] of y) kc(i, x, w)
      }
    if (e.param !== null && l !== "") {
      let { name: f, node: h } = e.param,
        y = Object.hasOwn(i, f) ? i[f] : void 0
      i[f] = wn(l)
      let g = ms(h, t, n, c, o, i)
      if (g !== null) return g
      kc(i, f, y)
    }
    if (e.wild !== null && r < n && e.wild.slots !== null) {
      sr = !0
      let f = ys(e.wild.slots, o)
      if (f !== null) return ((i["*"] = wn(t.slice(r))), f)
    }
    return null
  }
  function wn(e) {
    if (e.indexOf("%") === -1) return e
    try {
      return decodeURIComponent(e)
    } catch {
      return e
    }
  }
  function Rc(e) {
    if (e.indexOf(":") === -1) return null
    let t = xc.exec(e)
    if (t) return { pure: t[1], regex: null, names: [], literalChars: 0 }
    let n = [],
      r = "^",
      o = 0
    for (let i of e.matchAll(px)) {
      let a = i[1]
      if (a !== void 0) {
        if (n.includes(a)) throw Error(`Duplicate param :${a} in segment "${e}"`)
        ;(n.push(a), (r += "([^/]+?)"))
      } else {
        let l = i[0]
        ;((r += RegExp.escape(l)), (o += l.length))
      }
    }
    return { pure: null, regex: new RegExp(`${r}$`), names: n, literalChars: o }
  }
  var jt = null,
    gs = null
  function mt(e) {
    if (e === jt || e === null || typeof e !== "object") return
    if (typeof e.requestIP === "function") jt = e
  }
  function Ft(e, t) {
    if (gs === null) gs = new WeakMap()
    gs.set(e, t)
  }
  function rn(e, t = {}) {
    if (t.trustedHeader !== void 0) {
      let r = e.headers.get(t.trustedHeader)?.trim()
      return r ? Yi(r) : Sc(e)
    }
    let n = t.trustedProxies ?? 0
    if (n > 0) {
      let r = e.headers.get("x-forwarded-for")?.split(","),
        o = r?.[r.length - n]?.trim()
      if (o) return Yi(o)
    }
    return Sc(e)
  }
  function Sc(e) {
    let t = gs?.get(e) ?? jt?.requestIP(e)?.address
    return t ? Yi(t) : null
  }
  function Yi(e) {
    let t = e.toLowerCase()
    return t.startsWith("::ffff:") && t.includes(".") ? t.slice(7) : t
  }
  var dx = null,
    Tc = (e) => (dx ??= new TextDecoder()).decode(e)
  function hx(e, t) {
    if (Kt(e)) throw new Ae(e, [])
    return t
  }
  var ks = 1e3
  function Ec(e) {
    if (!Number.isInteger(e) || e < 0)
      throw RangeError(`maxFields must be a non-negative integer (got ${e}).`)
  }
  function Ic(e) {
    return new j({
      status: 400,
      code: "too_many_form_fields",
      message: `Form body exceeds the ${e}-field limit.`,
      why: "BunnyTS caps form fields by default, so one request can't hold memory and CPU with them.",
      fix: "Send fewer fields per request.",
    })
  }
  function Zi(e, t) {
    let n = t.maxFields ?? ks
    Ec(n)
    let r = t.rejectProtoKeys !== !1,
      o = {},
      i = 0
    return (
      e.forEach((a, l) => {
        if (++i > n) throw Ic(n)
        if (Kt(l)) {
          if (!r) return
          throw new j({
            status: 400,
            code: "prototype_pollution_rejected",
            message: `Forbidden key "${l}" in form body.`,
            why: "The form contained a prototype-chain key (__proto__, constructor, or prototype).",
            fix: "Remove forbidden keys from the form payload.",
          })
        }
        if (!Object.hasOwn(o, l)) {
          o[l] = a
          return
        }
        let c = o[l]
        if (Array.isArray(c)) c.push(a)
        else o[l] = [c, a]
      }),
      o
    )
  }
  function Ac(e, t = {}) {
    return Zi(e, t)
  }
  var _c = (e) => ({
    ...(e.rejectProtoKeys !== void 0 && { rejectProtoKeys: e.rejectProtoKeys }),
    ...(e.maxFormFields !== void 0 && { maxFields: e.maxFormFields }),
  })
  async function vn(e, t = {}) {
    let n = t.maxBytes ?? Je
    if (!e.body) return new Uint8Array(0)
    let r = e.headers.get("content-length")?.trim()
    if (r && /^\d+$/.test(r)) {
      let f = Number(r)
      if (f > n) throw Ht(f, n)
    }
    let o = null,
      i = null,
      a = 0,
      l = e.body.getReader()
    try {
      while (!0) {
        let { done: f, value: h } = await l.read()
        if (f) break
        if (!h) continue
        if (((a += h.byteLength), a > n)) throw (await l.cancel().catch(() => {}), Ht(a, n))
        if (o === null) o = h
        else if (i === null) i = [o, h]
        else i.push(h)
      }
    } finally {
      l.releaseLock?.()
    }
    if (o === null) return new Uint8Array(0)
    if (i === null) return o
    let c = new Uint8Array(a),
      p = 0
    for (let f = 0; f < i.length; f++) (c.set(i[f], p), (p += i[f].byteLength))
    return c
  }
  async function or(e, t = {}) {
    let n = t.maxBytes ?? Je
    if (!e.body) return ""
    let r = await vn(e, t)
    return r.byteLength === 0 ? "" : Tc(r)
  }
  async function ea(e, t = {}) {
    let n = await or(e, t)
    if (n === "") return
    let r = t.maxJsonDepth ?? Bt
    if (r > 0 && n.length > r * 2) Xn(n, r)
    let o =
        t.rejectProtoKeys !== !1 &&
        (n.includes("__proto__") || n.includes(ns) || n.includes("prototype") || n.includes("\\u")),
      i
    try {
      i = o ? JSON.parse(n, hx) : JSON.parse(n)
    } catch (a) {
      if (a instanceof Ae) throw a
      throw ir(a)
    }
    if (o) Nt(i)
    return i
  }
  function ta(e) {
    if (e === "application/json" || e.startsWith("application/json;")) return !0
    let t = e.indexOf(";"),
      n = (t < 0 ? e : e.slice(0, t)).trim().toLowerCase()
    return n === "application/json" || n.endsWith("+json")
  }
  async function na(e, t = {}) {
    let n = e.headers.get("content-type")
    if (!n || ta(n)) return ea(e, t)
    let r = n.trim().toLowerCase(),
      o = r.indexOf(";"),
      i = (o < 0 ? r : r.slice(0, o)).trim()
    if (i.startsWith("text/")) return or(e, t)
    if (i === "application/x-www-form-urlencoded")
      return Zi(new URLSearchParams(await or(e, t)), _c(t))
    if (i === "multipart/form-data") {
      let a = t.maxFormFields ?? ks
      Ec(a)
      let l = await vn(e, t),
        c
      try {
        c = await new Response(l, { headers: { "content-type": n } }).formData()
      } catch (f) {
        throw new j({
          status: 400,
          code: "invalid_form_data",
          message: "Request body is not valid multipart/form-data.",
          fix: "Send a multipart body whose boundary matches the Content-Type header.",
          cause: f,
        })
      }
      if (t.coerceFormData) return Zi(c, _c(t))
      let p = 0
      return (
        c.forEach(() => {
          if (++p > a) throw Ic(a)
        }),
        c
      )
    }
    return (await vn(e, t)).buffer
  }
  function ra(e, t) {
    let n = 0
    return e.pipeThrough(
      new TransformStream({
        transform(r, o) {
          if (((n += r.byteLength), n > t)) o.error(Ht(n, t))
          else o.enqueue(r)
        },
      }),
    )
  }
  function Ht(e, t) {
    return new j({
      status: 413,
      code: "body_too_large",
      message: `Request body exceeds the ${t}-byte limit (got ${e} bytes).`,
      why: "BunnyTS caps request bodies by default to prevent memory-exhaustion DoS.",
      fix: "Send a smaller payload, or raise `bodyLimitBytes` for this route or in `security`.",
    })
  }
  function Pc(e) {
    return new j({
      status: 400,
      code: "prototype_pollution_rejected",
      message: e.message,
      why: "Request JSON contained a forbidden prototype-chain key (__proto__, constructor, or prototype).",
      fix: "Remove forbidden keys from the JSON payload.",
    })
  }
  function ir(e) {
    return new j({
      status: 400,
      code: "invalid_json",
      message: "Request body is not valid JSON.",
      why: e instanceof Error ? e.message : String(e),
      fix: "Ensure the payload is well-formed JSON and the Content-Type header matches.",
      cause: e,
    })
  }
  async function mx(e, t) {
    try {
      return await na(e, t)
    } catch (n) {
      if (n instanceof Ae) throw Pc(n)
      throw n
    }
  }
  function yx(e, t) {
    let n = e.headers.get("content-length")
    if (n !== null) {
      let i = sa(n)
      if (i > t) throw Ht(i, t)
    }
    if (e.body === null) return e
    let r = new Request(e, { body: ra(e.body, t) }),
      o = rn(e)
    if (o !== null) Ft(r, o)
    return r
  }
  function sa(e) {
    let t = 0,
      n = e.length
    while (t < n && e.charCodeAt(t) <= 32) t++
    while (n > t && e.charCodeAt(n - 1) <= 32) n--
    if (t === n) return -1
    let r = 0
    for (let o = t; o < n; o++) {
      let i = e.charCodeAt(o) - 48
      if (i < 0 || i > 9) return -1
      if (((r = r * 10 + i), !Number.isSafeInteger(r))) return -1
    }
    return r
  }
  function Cc(e, t, n, r, o, i, a, l, c) {
    try {
      if (a.maxJsonDepth > 0 && t > a.maxJsonDepth * 2) Tl(e, a.maxJsonDepth, a.rejectProtoKeys)
      else if (a.rejectProtoKeys) Nt(e)
      let p = n.handler
      if (c !== null) {
        let h = c.validate(e),
          y = (g) => {
            if (g.issues?.length) throw new Pe(g.issues)
            let x = new xe(o, r, l, g.value)
            return Mt(p(x), i, a, n, o, x)
          }
        return U(h)
          ? Promise.resolve(h)
              .then(y)
              .catch((g) => he(g, i, a, !1, o))
          : y(h)
      }
      let f = new xe(o, r, l, e)
      return Mt(p(f), i, a, n, o, f)
    } catch (p) {
      return he(p instanceof Ae ? Pc(p) : p, i, a)
    }
  }
  function gx(e, t, n, r, o, i) {
    let a = n.headers,
      l = a.get("content-type"),
      c = l !== null && ta(l) ? a.get("content-length") : null
    if (c === null) return null
    let p = sa(c)
    if (p <= 0) return null
    let f = e.bodyLimitBytes
    if (p > f) return he(Ht(p, f), r, o)
    let h = e.route.body ? e.route.body["~standard"] : null
    return vn(n, { maxBytes: f }).then(
      (y) => {
        let g = y.byteLength === 0 ? "" : Tc(y)
        if (o.maxJsonDepth > 0 && g.length > o.maxJsonDepth * 2)
          try {
            Xn(g, o.maxJsonDepth)
          } catch (w) {
            return he(w, r, o)
          }
        let x
        try {
          x = JSON.parse(g)
        } catch (w) {
          return he(ir(w), r, o)
        }
        return Cc(x, g.length, e, t, n, r, o, i, h)
      },
      (y) => he(y instanceof j ? y : ir(y), r, o),
    )
  }
  function kx(e, t, n, r, o, i, a) {
    let l = e.bodyLimitBytes,
      c = (f) => he(ir(f), !1, t),
      p = (f) => he(ir(f), !0, t)
    return (f, h) => {
      if (h !== jt && h !== void 0) mt(h)
      let y = f.headers,
        g = !1
      if (t.checkUrl) {
        let I = f.url
        if (((g = t.hstsEnv !== !1 && Zt(I)), t.rejectMethodOverride)) {
          let H = nn(f, I, I.indexOf("?"), g, t, y)
          if (H !== null) return H
        }
      }
      let x = o ? (f.params ?? je) : je,
        w = y.get("content-type"),
        R = w !== null && ta(w) ? y.get("content-length") : null
      if (R === null) return a(e, x, f, g, i)
      let T = sa(R)
      if (T <= 0) return a(e, x, f, g, i)
      if (T > l) return he(Ht(T, l), g, t)
      return f.json().then((I) => Cc(I, T, e, x, f, g, t, n, r), g ? p : c)
    }
  }
  var Rn = { parseBody: mx, limitReq: yx, fastJsonPost: gx, compileJsonPost: kx }
  var Nc = new WeakMap()
  function xx(e, t) {
    if (t !== null && typeof t === "object" && typeof t.upgrade === "function") Nc.set(e, t)
  }
  function Dc(e) {
    return Nc.get(e)
  }
  function Oc(e) {
    if (!URL.canParse(e)) return !1
    let { hostname: t } = new URL(e)
    return t === "localhost" || t === "127.0.0.1" || t === "[::1]"
  }
  function Lc(e, t, n) {
    if (n) return
    let r = e.headers.get("origin")
    if (r === null) return
    if (t !== null && t.has(r)) return
    if (URL.canParse(e.url)) {
      if (new URL(e.url).origin === r) return
      if (Oc(e.url) && Oc(r)) return
    }
    throw new j({
      status: 403,
      code: "ws_origin_forbidden",
      message: "WebSocket origin is not allowed.",
      why: "The request Origin header is not same-origin or listed in allowedOrigins.",
      fix: "Add the client origin to `allowedOrigins` on the `.ws()` route.",
    })
  }
  function Mc(e, t) {
    if (!t || t.length === 0) return
    let n = e.headers.get("sec-websocket-protocol")
    if (!n) return
    let r = n.split(",").map((o) => o.trim())
    for (let o = 0; o < r.length; o++) {
      let i = r[o]
      if (i && t.includes(i)) return i
    }
    return
  }
  function bx(e, t) {
    if (t === void 0 || t === null) return
    if (typeof t === "string" || t instanceof ArrayBuffer || ArrayBuffer.isView(t)) {
      e.send(t)
      return
    }
    e.send(JSON.stringify(t))
  }
  function wx(e, t) {
    if (t instanceof Pe) {
      e.send(
        JSON.stringify({
          error: {
            code: "validation_failed",
            message: "WebSocket message failed validation.",
            details: { issues: t.issues.map((n) => ({ path: Ze(n), message: n.message })) },
          },
        }),
      )
      return
    }
    e.send(JSON.stringify({ error: { code: t.code ?? "ws_invalid_message", message: t.message } }))
  }
  function ar(e, t) {
    return { ws: e, req: t.req, params: t.params, query: t.query, headers: t.headers, ctx: t.ctx }
  }
  function Bc(e, t, n) {
    if (t.error)
      try {
        let r = t.error({ ...ar(e, t), error: n })
        if (U(r))
          Promise.resolve(r).catch((o) => {
            console.error("bunny: websocket error hook failed", o)
          })
        return
      } catch (r) {
        console.error("bunny: websocket error hook failed", r)
        return
      }
    if (n instanceof Pe || n instanceof j) {
      try {
        wx(e, n)
      } catch {}
      return
    }
    console.error("bunny: unhandled websocket error", n)
  }
  function vx(e, t, n) {
    if (typeof e !== "string") return e
    if (t > 0 && e.length > t * 2) Xn(e, t)
    let r
    try {
      r = JSON.parse(e)
    } catch {
      throw new j({
        status: 400,
        code: "invalid_json",
        message: "WebSocket message is not valid JSON.",
      })
    }
    if (t > 0 && e.length > t * 2) ss(r, t)
    if (n)
      try {
        Nt(r)
      } catch (o) {
        if (o instanceof Ae)
          throw new j({ status: 400, code: "prototype_pollution_rejected", message: o.message })
        throw o
      }
    return r
  }
  function xs(e, t, n) {
    try {
      let r = n()
      if (U(r)) Promise.resolve(r).catch((o) => Bc(e, t, o))
    } catch (r) {
      Bc(e, t, r)
    }
  }
  function oa(e = {}, t = Je) {
    return {
      maxPayloadLength: e.maxPayloadLength ?? t,
      idleTimeout: e.idleTimeout ?? 120,
      backpressureLimit: e.backpressureLimit ?? 1048576,
      closeOnBackpressureLimit: e.closeOnBackpressureLimit ?? !0,
      sendPings: e.sendPings ?? !0,
      open(n) {
        let r = n.data
        if (!r.open) return
        xs(n, r, () => r.open(ar(n, r)))
      },
      message(n, r) {
        let o = n.data
        if (!o.onMessage) return
        xs(n, o, async () => {
          let i = r
          if (o.messageSchema !== null) {
            let l = vx(r, o.maxJsonDepth ?? Bt, o.rejectProtoKeys)
            i = await Lt(o.messageSchema, l)
          }
          let a = await o.onMessage({ ...ar(n, o), message: i, raw: r })
          if (a !== void 0) bx(n, a)
        })
      },
      drain(n) {
        let r = n.data
        if (!r.drain) return
        xs(n, r, () => r.drain(ar(n, r)))
      },
      close(n, r, o) {
        let i = n.data
        if (!i.close) return
        xs(n, i, () => i.close({ ...ar(n, i), code: r, reason: o }))
      },
    }
  }
  var bs = { createHandler: oa, bindServer: xx }
  var sn = Object.freeze([]),
    ws = Object.freeze({})
  async function ia() {}
  var Rx = Object.freeze({
      derive: sn,
      preRoute: sn,
      before: sn,
      after: sn,
      onNotFound: sn,
      onError: sn,
      onResponse: sn,
      hasLifecycle: !1,
      reportsErrors: !1,
    }),
    jc = Object.freeze({ env: ws, staticCtx: Dt(ws) })
  function Fc(e) {
    if (e.length === 0) return Rx
    let t = [],
      n = [],
      r = [],
      o = [],
      i = [],
      a = [],
      l = [],
      c = !1
    for (let p of e) {
      if (p.reportsErrors) c = !0
      if (p.derive) t.push(p.derive)
      let f = p.request
      if (!f) continue
      if (f.preRoute) n.push(f.preRoute)
      if (f.before) r.push(f.before)
      if (f.after) o.push(f.after)
      if (f.onNotFound) i.push(f.onNotFound)
      if (f.onError) a.push(f.onError)
      if (f.onResponse) l.push(f.onResponse)
    }
    return {
      derive: t,
      preRoute: n,
      before: r,
      after: o,
      onNotFound: i,
      onError: a,
      onResponse: l,
      hasLifecycle: r.length + o.length + a.length > 0,
      reportsErrors: c,
    }
  }
  async function aa(e, t = e.length) {
    for (let n = t - 1; n >= 0; n--)
      try {
        await e[n]?.dispose?.()
      } catch (r) {
        console.error("bunny: plugin dispose failed:", r)
      }
  }
  function ua(e, t) {
    for (let n of Object.values(e)) {
      if (n === null || typeof n !== "object") continue
      let r = n
      if (typeof r[Symbol.asyncDispose] === "function") {
        let o = r[Symbol.asyncDispose]
        t.push(() => o.call(n))
      } else if (typeof r[Symbol.dispose] === "function") {
        let o = r[Symbol.dispose]
        t.push(() => o.call(n))
      }
    }
  }
  async function ur(e) {
    for (let t = e.length - 1; t >= 0; t--)
      try {
        await e[t]()
      } catch (n) {
        console.error("bunny: disposer failed:", n)
      }
  }
  function Hc(e, t) {
    let n = ws,
      r,
      o = {},
      i = [],
      a = 0,
      l = (y) => {
        if (((n = n === ws ? { ...y.env } : { ...n, ...y.env }), y.wrapScope)) r = y.wrapScope
      },
      c = (y) => {
        if (y && typeof y === "object") (Object.assign(o, y), ua(y, i))
      },
      p = (y) => {
        if (a === 0 && i.length === 0) throw y
        return aa(e, a)
          .then(() => ur(i))
          .then(() => {
            throw y
          })
      },
      f = (y) => {
        try {
          for (let g = y; g < e.length; g++) {
            let x = e[g]
            if (x.context) {
              let w = x.context(n)
              if (U(w))
                return Promise.resolve(w).then(
                  async (R) => {
                    try {
                      if ((c(R), x.build)) await x.build(t)
                      a = g + 1
                    } catch (T) {
                      return p(T)
                    }
                    return f(g + 1)
                  },
                  (R) => p(R),
                )
              c(w)
            }
            if (x.build) {
              let w = x.build(t)
              if (U(w))
                return Promise.resolve(w).then(
                  () => ((a = g + 1), f(g + 1)),
                  (R) => p(R),
                )
            }
            a = g + 1
          }
        } catch (g) {
          return p(g)
        }
        return {
          env: n,
          staticCtx: Dt(o),
          ...(r !== void 0 && { wrapScope: r }),
          ...(i.length > 0 && { disposeContext: () => ur(i) }),
        }
      },
      h = (y) => {
        for (let g = y; g < e.length; g++) {
          let x = e[g]
          if (!x.loadEnv) continue
          let w = x.loadEnv()
          if (U(w)) return Promise.resolve(w).then((R) => (l(R), h(g + 1)))
          l(w)
        }
        return f(0)
      }
    return h(0)
  }
  function lr(e, t, n) {
    if (U(n)) return n.then((i) => lr(e, t, i))
    let r = (i) => console.error("bunny: onResponse hook failed", i),
      o = null
    for (let i of e.onResponse) {
      let a = () => i({ req: t, res: n })
      try {
        if (o !== null) o = o.then(a).catch(r)
        else {
          let l = a()
          if (U(l)) o = l.catch(r)
        }
      } catch (l) {
        r(l)
      }
    }
    return o === null ? n : o.then(() => n)
  }
  function Sx(e, t, n, r) {
    let o = e.handler
    return (i, a) => {
      if (a !== jt && a !== void 0) mt(a)
      try {
        let l = new xe(i, r ? (i.params ?? je) : je, n),
          c = o(l)
        if (!l.hasResponseSideEffects) {
          if (typeof c === "string") return new Response(c)
          if (c !== null && typeof c === "object" && Yn(c)) return Response.json(c)
        }
        return Mt(c, !1, t, e, i, l)
      } catch (l) {
        return he(l, !1, t)
      }
    }
  }
  function qc(e, t, n, r, o) {
    let i = {},
      a = new Map()
    for (let g of e) {
      let x = a.get(g.path)
      if (x !== void 0) {
        if (x.some((w) => w.method === g.method))
          throw Error(`Duplicate route: ${g.method} ${g.path}`)
        x.push(g)
      } else a.set(g.path, [g])
    }
    if (t.hooks.preRoute.length > 0) return i
    let l = n(),
      c =
        t.formatError === void 0 &&
        l !== null &&
        !t.hooks.hasLifecycle &&
        t.hooks.derive.length === 0,
      p = c && !t.checkUrl && !t.useHeaders,
      f = (g, x) => {
        if (p && !g.hasInput) return Sx(g, t, l.staticCtx, x)
        if (
          c &&
          g.body !== null &&
          !g.rawBody &&
          !g.route.params &&
          !g.route.query &&
          !g.route.headers
        )
          return g.body.compileJsonPost(
            g,
            t,
            l.staticCtx,
            g.route.body ? g.route.body["~standard"] : null,
            x,
            l,
            o,
          )
        let w = c && !g.hasInput,
          R = g.handler,
          T = l?.staticCtx
        return (I, H) => {
          if (H !== jt && H !== void 0) mt(H)
          let W = !1
          if (t.checkUrl) {
            let K = I.url
            if (((W = t.hstsEnv !== !1 && Zt(K)), t.rejectMethodOverride)) {
              let ie = nn(I, K, K.indexOf("?"), W, t)
              if (ie !== null) return ie
            }
          }
          let q = x ? (I.params ?? je) : je
          if (w && T !== void 0)
            try {
              let K = new xe(I, q, T)
              return Mt(R(K), W, t, g, I, K)
            } catch (K) {
              return he(K, W, t)
            }
          let ee = n()
          return ee === null ? r(I, W, (K) => o(g, q, I, W, K)) : o(g, q, I, W, ee)
        }
      },
      h =
        l !== null &&
        !t.hooks.hasLifecycle &&
        t.hooks.onResponse.length === 0 &&
        t.hooks.derive.length === 0,
      y = wc(a.keys())
    for (let [g, x] of a) {
      if (!Xi(g) || y.has(g)) continue
      let w = Ki(g),
        R = {},
        T = x.some((I) => I.method === "HEAD")
      for (let I of x) {
        let H = I.route.capabilities?.ws,
          W = I.route.staticResponse,
          q
        if (h && I.route.kind === "static" && W !== void 0) {
          let ee = Tx(W, t.useHeaders, I.headers)
          q = t.checkUrl ? _x(ee, t, f(I, w)) : ee
        } else q = f(I, w)
        if (H !== void 0 && typeof q === "function") {
          let ee = q
          q = (K, ie) => {
            if (ie !== void 0) H.bindServer(K, ie)
            return ee(K, ie)
          }
        }
        if (t.hooks.onResponse.length > 0 && typeof q === "function") {
          let ee = q
          q = (K, ie) => lr(t.hooks, K, ee(K, ie))
        }
        if (((R[I.method] = q), I.method === "GET" && !T && H === void 0)) R.HEAD = q
      }
      i[g] = R
    }
    return i
  }
  function _x(e, t, n) {
    return (r, o) => {
      let i = r.url
      if (t.hstsEnv !== !1 && Zt(i)) return n(r, o)
      if (t.rejectMethodOverride) {
        let a = nn(r, i, i.indexOf("?"), !1, t)
        if (a !== null) return a
      }
      return e.clone()
    }
  }
  function Tx(e, t, n) {
    let r = e.headers.has("server")
    if (!t && n === null && !r) return e
    let o = e.clone()
    if (t) return rs(o, { https: !1, emitHsts: !1, ...(n !== null && { overrides: n }) })
    let i = (a) => {
      if ((a.delete("server"), n !== null))
        for (let l in n) {
          if (!Object.hasOwn(n, l)) continue
          let c = l.toLowerCase()
          if (c === "server") continue
          let p = n[l]
          if (p !== void 0) a.set(c, p)
        }
    }
    try {
      return (i(o.headers), o)
    } catch {
      let a = new Headers(o.headers)
      return (
        i(a),
        new Response(o.body, { status: o.status, statusText: o.statusText, headers: a })
      )
    }
  }
  var Uc = null
  function Vc(e) {
    return Uc?.get(e)
  }
  function Sn(e = {}) {
    let t = e.security === void 0 ? Qe : { ...Qe, ...e.security, serverHeader: !1 },
      n = e.routes ? [...e.routes] : []
    if (e.groups)
      for (let P of e.groups) n.push(...("toRouteGroup" in P ? P.toRouteGroup().routes : P.routes))
    if (e.router) Wc(e.router, n)
    let r = e.plugins ?? [],
      o = !1,
      i = !1
    for (let P of r) {
      if (P.transformRoute) for (let J = 0; J < n.length; J++) n[J] = P.transformRoute(n[J])
      if (P.loadEnv || P.context || P.build) o = !0
      if (P.dispose || P.context) i = !0
    }
    let a,
      l = n.map((P) => ((a ??= P.capabilities?.ws), hc(P, t))),
      c = null,
      p = () => {
        if (c === null) {
          let P = new zi()
          for (let J of l) P.add(J)
          c = P
        }
        return c
      },
      f = Fc(r),
      h = dc(t, f, e.formatError),
      y = a?.createHandler(e.websocket, t.bodyLimitBytes),
      g = null,
      x = o ? null : jc,
      w = "idle",
      R,
      T,
      I = (P) => ((x = P), (w = "idle"), (g = null), P),
      H = () => {
        if (x !== null) return x
        if (g !== null) return g
        let P = Hc(r, Ke)
        if (U(P))
          return (g = P.then(I, (J) => {
            throw ((g = null), J)
          }))
        return I(P)
      },
      W = () => {
        try {
          let P = H()
          return U(P) ? P.then(ia) : Promise.resolve()
        } catch (P) {
          return Promise.reject(P)
        }
      },
      q = (P, J) => yc(J, h, P, typeof w === "number" ? w : 0),
      ee = (P, J, te) => {
        if (g === null && typeof w === "number" && w > Date.now()) return q(P, J)
        let Z = (X) => {
          if (w === "idle" && X !== T) ((T = X), console.error("bunny: startup failed", X))
          return q(P, J)
        }
        try {
          let X = H()
          return U(X) ? X.then(te, Z) : te(X)
        } catch (X) {
          return Z(X)
        }
      },
      K = !f.hasLifecycle && f.derive.length === 0,
      ie = f.preRoute.length > 0,
      _e = f.onNotFound.length > 0,
      Et = K && h.formatError === void 0,
      it = (P, J, te, Z, X) => {
        if (K && !Zl()) {
          if (!P.hasInput)
            try {
              let de = new xe(te, J, X.staticCtx)
              return Mt(P.handler(de), Z, h, P, te, de)
            } catch (de) {
              return he(de, Z, h, !1, te)
            }
          if (
            Et &&
            P.body !== null &&
            !P.rawBody &&
            !P.route.params &&
            !P.route.query &&
            !P.route.headers
          ) {
            let de = P.body.fastJsonPost(P, J, te, Z, h, X.staticCtx)
            if (de !== null) return de
          }
        }
        return mc(h, P, J, te, Z, X)
      },
      Xe = (P, J, te, Z, X) =>
        X.wrapScope !== void 0 ? X.wrapScope(() => it(P, J, te, Z, X)) : it(P, J, te, Z, X),
      at = (P, J, te, Z, X) => {
        let de = tr(J, te),
          Pt = P.method,
          Gt = p(),
          Ct = Gt.matchStatic(Pt, de)
        if (Ct !== void 0 && Ct !== null) return Xe(Ct, je, P, Z, X)
        let zt = Gt.findDynamic(Pt, de)
        if (zt !== null) return Xe(zt.route, zt.params, P, Z, X)
        let xn = Ct === null || bc() ? Gt.allow(de) : null
        if (!_e) return Ji(Pt, de, xn, Z, h, P)
        return $c(f.onNotFound, P, Z, h, () => Ji(Pt, de, xn, Z, h, P))
      },
      ut = (P, J, te, Z) => {
        let X = J.indexOf("?")
        if (h.rejectMethodOverride) {
          let de = nn(P, J, X, te, h)
          if (de !== null) return de
        }
        if (!ie) return at(P, J, X, te, Z)
        return $c(f.preRoute, P, te, h, () => at(P, J, X, te, Z))
      },
      lt = (P, J) => {
        if (J !== void 0) (mt(J), a?.bindServer(P, J))
        let te = P.url,
          Z = Zt(te)
        return x === null ? ee(P, Z, (X) => ut(P, te, Z, X)) : ut(P, te, Z, x)
      },
      It = f.onResponse.length > 0 ? (P, J) => lr(f, P, lt(P, J)) : lt,
      At = qc(l, h, () => x, ee, Xe),
      ct = !1,
      pt =
        i || o
          ? async () => {
              if (ct) return
              ;((ct = !0), R?.(), (w = "idle"))
              let P = (await g?.catch(() => null)) ?? x
              if (P !== null) (await aa(r), await P.disposeContext?.())
            }
          : ia,
      Ke = {
        fetch: It,
        routes: At,
        ...(y !== void 0 && { websocket: y }),
        routeList: Object.freeze(n),
        config: e,
        ready: W,
        dispose: pt,
        [Symbol.asyncDispose]: pt,
      }
    if (o)
      (Uc ??= new WeakMap()).set(Ke, {
        isReady: () => x !== null,
        boot: H,
        setRetry: (P) => {
          w = P
        },
        onDispose: (P) => {
          R = P
        },
      })
    return Ke
  }
  async function $c(e, t, n, r, o) {
    try {
      for (let i of e) {
        let a = await i({ req: t })
        if (a instanceof Response) return ht(a, n, r)
      }
    } catch (i) {
      return he(i, n, r, !1, t)
    }
    return o()
  }
  function Wc(e, t, n = []) {
    for (let [r, o] of Object.entries(e)) {
      if (!o || typeof o !== "object") continue
      let i = o
      if (
        typeof i.handler === "function" &&
        typeof i.method === "string" &&
        typeof i.path === "string"
      )
        t.push({ ...o, clientPath: [...n, r] })
      else Wc(o, t, [...n, r])
    }
  }
  function Jc(e) {
    return ({ ctx: t, input: n, next: r, req: o, path: i, params: a }) => {
      let l = e({ ctx: t, input: n, req: o, path: i, params: a })
      return U(l) ? l.then(() => r()) : r()
    }
  }
  function Gc(e) {
    return ({ ctx: t, next: n, req: r }) => {
      let o = (a) => {
          let l = e({ ctx: t, output: a, req: r })
          return U(l) ? l.then(() => a) : a
        },
        i = n()
      return U(i) ? i.then(o) : o(i)
    }
  }
  function zc(e) {
    return ({ ctx: t, next: n, req: r }) => {
      let o = (i) => {
        let a = e({ ctx: t, error: i, req: r })
        if (U(a))
          return a.then(() => {
            throw i
          })
        throw i
      }
      try {
        let i = n()
        return U(i) ? i.then(void 0, o) : i
      } catch (i) {
        return o(i)
      }
    }
  }
  function Xc(e) {
    return ({ ctx: t, next: n, req: r }) => {
      let o = (a) => {
          let l = e({ ctx: t, output: a, req: r })
          return U(l) ? l.then(() => a) : a
        },
        i = (a) => {
          let l = e({ ctx: t, error: a, req: r })
          if (U(l))
            return l.then(() => {
              throw a
            })
          throw a
        }
      try {
        let a = n()
        return U(a) ? a.then(o, i) : o(a)
      } catch (a) {
        return i(a)
      }
    }
  }
  function la(e, t, n) {
    let r = e.length
    if (r === 0) return t
    if (r === 1) {
      let i = e[0]
      return (a) =>
        i({ ctx: a.ctx, input: a, req: a.req, path: n, params: a.params, next: () => t(a) })
    }
    let o = (i) => t(i)
    for (let i = r - 1; i >= 0; i--) {
      let a = e[i],
        l = o
      o = (c, p, f, h, y) =>
        a({
          ctx: p,
          input: y !== void 0 ? y : c,
          req: f,
          path: n,
          params: h,
          next: (g) => l(c, p, f, h, g),
        })
    }
    return (i) => o(i, i.ctx, i.req, i.params, void 0)
  }
  var Kc = new WeakMap()
  function Fe(e, t) {
    return (Kc.set(e, t), e)
  }
  function ca(e) {
    return Kc.get(e) ?? e.__bunnyTag
  }
  function pa(e) {
    return ca(e) ?? (e.name || "middleware")
  }
  function He(e, t, n) {
    if (t.length === 0) return e.path === n ? e : { ...e, path: n }
    let { staticResponse: r, ...o } = e
    return {
      ...o,
      path: n,
      kind: "fn",
      handler: la(t, e.handler, n),
      middlewareTags: [...t.map(pa), ...(e.middlewareTags ?? [])],
    }
  }
  function Qc(e) {
    let t = e.length
    if (t === 0) return (r, o) => o()
    let n = (r, o) => o()
    for (let r = t - 1; r >= 0; r--) {
      let o = e[r],
        i = n
      n = (a, l, c) =>
        o({
          ctx: a.ctx,
          input: c !== void 0 ? c : a.input,
          req: a.req,
          path: a.path,
          params: a.params,
          next: (p) => i(a, l, p),
        })
    }
    return (r, o) => n(r, o, void 0)
  }
  var vs = new Map(),
    Yc = !1
  function Ex() {
    if (Yc) return
    Yc = !0
    let e = (t) => {
      let n = [...vs.entries()]
      ;(vs.clear(),
        Promise.allSettled(n.map(([r, o]) => r.close(!0, o))).finally(() => {
          process.exit(t === "SIGINT" ? 130 : 143)
        }))
    }
    ;(process.on("SIGTERM", () => e("SIGTERM")), process.on("SIGINT", () => e("SIGINT")))
  }
  function Zc(e, t, n, r) {
    let i = r.port ?? n.port ?? Number(process.env.PORT ?? 3e3),
      a = r.hostname ?? n.hostname ?? "0.0.0.0",
      l = r.idleTimeout ?? n.idleTimeout ?? 10,
      c = r.maxRequestBodySize ?? n.maxRequestBodySize ?? os(t),
      p = r.development ?? n.development,
      f = r.http2 ?? n.http2,
      h = r.http3 ?? n.http3,
      y = r.tls ?? n.tls,
      g = r.reusePort ?? n.reusePort,
      x = r.banner ?? !1,
      w = r.drain !== !1,
      R = t.websocket
        ? r.websocket
          ? oa({ ...n.websocket, ...r.websocket }, n.bodyLimitBytes ?? Qe.bodyLimitBytes)
          : t.websocket
        : void 0,
      T = Bun.serve({
        port: i,
        hostname: a,
        routes: t.routes,
        fetch: t.fetch,
        idleTimeout: l,
        maxRequestBodySize: c,
        ...(R !== void 0 && { websocket: R }),
        ...(p !== void 0 && { development: p }),
        ...(f !== void 0 && { http2: f }),
        ...(h !== void 0 && { http3: h }),
        ...(y !== void 0 && { tls: y }),
        ...(g !== void 0 && { reusePort: g }),
      })
    if (x) {
      let I = t.routeList.length,
        H = y ? "https" : "http",
        W = `${f ? " [h2]" : ""}${h ? " [h3]" : ""}`
      console.log(
        `${n.name} ${n.version} listening on ${H}://${T.hostname}:${T.port}${W} (${I} ${I === 1 ? "route" : "routes"})`,
      )
    }
    if (w) (vs.set(e, r.drainTimeoutMs ?? 9e3), Ex())
    return T
  }
  async function e1(e, t, n = !0, r) {
    if (!t) return
    vs.delete(e)
    let o = t.stop(!n)
    if (n && r !== void 0) {
      let i,
        a = new Promise((l) => {
          i = setTimeout(() => l(t.stop(!0)), r)
        })
      try {
        await Promise.race([o, a])
      } finally {
        clearTimeout(i)
      }
    } else await o
  }
  var Ix = 1e3,
    Ax = 3e4
  function t1(e) {
    let { owner: t, built: n, defaults: r, opts: o, startup: i, isActive: a, onServer: l } = e,
      c = Vc(n)
    if (i === "strict" && c !== void 0 && !c.isReady()) {
      let p = c.boot()
      if (U(p)) {
        p.then(
          () => {
            if (a()) l(Zc(t, n, r, o))
          },
          async (f) => {
            if (!a()) return
            ;(console.error("bunny: startup failed", f),
              await n.dispose().catch(() => {}),
              process.exit(1))
          },
        )
        return
      }
    }
    if ((l(Zc(t, n, r, o)), i === "retry" && c !== void 0)) Px(n, c)
  }
  function Px(e, t) {
    if (t.isReady()) return
    let n = Ix,
      r,
      o = !1,
      i = !1
    t.onDispose(() => {
      ;((o = !0), clearTimeout(r), (r = void 0))
    })
    let a = () => {
      if (o || t.isReady()) return
      ;((r = void 0),
        t.setRetry("attempting"),
        e.ready().then(
          () => {
            if (!o && i) console.log("bunny: startup recovered")
          },
          (l) => {
            if (o) return
            i = !0
            let c = n
            ;((n = Math.min(n * 2, Ax)),
              t.setRetry(Date.now() + c),
              console.error(`bunny: startup failed, retrying in ${Math.ceil(c / 1e3)}s`, l),
              (r = setTimeout(a, c)))
          },
        ))
    }
    a()
  }
  class fa {
    #t
    getStore() {
      return this.#t
    }
    run(e, t) {
      let n = this.#t
      this.#t = e
      let r = () => {
          this.#t = n
        },
        o
      try {
        o = t()
      } catch (i) {
        throw (r(), i)
      }
      if (o instanceof Promise) o.then(r, r)
      else r()
      return o
    }
  }
  var on = "@bunnyts/core:env",
    da = null
  function n1() {
    let e = da?.getStore()
    if (!e)
      throw new j({
        status: 500,
        message: "useEnv() called outside a request scope.",
        why: "AsyncLocalStorage has no env; the app is likely not initialized.",
        fix: "Ensure code paths using useEnv() run inside the app.fetch() pipeline.",
      })
    return e
  }
  function Rs() {
    return da?.getStore() ?? {}
  }
  function ha(e, t) {
    return (da ??= new fa()).run(e, t)
  }
  function qt(e) {
    let t = (n) => {
      if (e.secrets?.length) ma(n, e.secrets)
      return { env: n, wrapScope: (r) => ha(n, r) }
    }
    return {
      name: on,
      scope: "root",
      envConfig: e,
      loadEnv() {
        let n = r1(e.schema ? [e.schema] : [], e.source)
        return U(n) ? n.then(t) : t(n)
      },
    }
  }
  function Cx(e, t) {
    let n = e.replace(/(received )"[\s\S]*$/i, "$1[redacted]")
    if (!t) return n
    return (
      (n = n.replaceAll(JSON.stringify(t), "[redacted]").replaceAll(`"${t}"`, "[redacted]")),
      t.length >= 4 ? n.replaceAll(t, "[redacted]") : n
    )
  }
  function r1(e, t = process.env) {
    if (e.length === 0) return { ...t }
    let n = {},
      r = [],
      o = (a, l) => {
        if (l.issues?.length) {
          for (let c of l.issues) {
            let p = Ze(c)
            r.push({
              layer: a,
              path: p.join(".") || "(root)",
              message: Cx(String(c.message), t[p[0] ?? ""]),
            })
          }
          return
        }
        if ("value" in l && l.value && typeof l.value === "object") Object.assign(n, l.value)
      },
      i = (a) => {
        for (let l = a; l < e.length; l++) {
          let c = e[l]["~standard"].validate(t)
          if (U(c)) return Promise.resolve(c).then((p) => (o(l, p), i(l + 1)))
          o(l, c)
        }
        if (r.length > 0) throw new Ss(r)
        return n
      }
    return i(0)
  }
  async function s1(e, t = process.env) {
    return r1(e, t)
  }
  class Ss extends Error {
    issues
    constructor(e) {
      ;(super(`Environment did not match declared schema:
${e.map((t) => `  layer ${t.layer} ${t.path}: ${t.message}`).join(`
`)}`),
        (this.name = "EnvParseError"),
        (this.issues = e))
    }
  }
  var _s = Symbol.for("@bunnyts/core/secret-paths")
  function ma(e, t) {
    return Object.defineProperty(e, _s, { value: Object.freeze([...t]), enumerable: !1 })
  }
  function o1(e) {
    return e[_s]
  }
  function i1(e) {
    return e
  }
  function a1(e, t, n, r) {
    let o = e.config
    if (o.security && Object.keys(o.security).length > 0)
      throw Error(
        "Bunny.use: mounted sub-app overrides `security`, which only applies to the root app. Why: silently dropping security overrides can weaken protection without warning. Fix: configure `security` on the root app instead.",
      )
    if (o.formatError !== void 0)
      throw Error(
        "Bunny.use: mounted sub-app sets `formatError`, which only applies to the root app. Why: error formatting is app-wide and silently dropping it would change wire responses without warning. Fix: configure `formatError` on the root app instead.",
      )
    if (o.websocket !== void 0)
      throw Error(
        "Bunny.use: mounted sub-app sets `websocket` server limits, which only apply to the root app. Why: `Bun.serve({ websocket })` options are server-wide. Fix: configure `websocket` options on the root app (`.ws()` routes themselves mount normally on sub-apps).",
      )
    let i = [],
      a = [],
      l = [],
      c = []
    for (let x of o.plugins ?? []) {
      if (x.loadEnv !== void 0)
        throw Error(
          "Bunny.use: mounted sub-app declares `env`, which only runs on the root app. Why: silently dropping it leaves env unvalidated and `useEnv()` empty. Fix: declare `env` on the root app instead.",
        )
      let w = []
      if (x.request?.preRoute) w.push("request.preRoute")
      if (x.request?.onNotFound) w.push("request.onNotFound")
      if (x.request?.onResponse) w.push("request.onResponse")
      if (x.context && x.scope !== "scoped") w.push("context")
      if (x.build) w.push("build")
      if (w.length > 0 || x.scope === "root")
        throw Error(
          `Bunny.use: mounted sub-app has plugin "${x.name}" with app-wide hooks (${w.join(", ") || "root"}). Why: silently dropping them disables protection such as webhook checks, CORS, or CSP, and they can't be scoped to a mounted prefix. Fix: register "${x.name}" on the root app instead.`,
        )
      if (x.scope === "scoped" && x.context) {
        if ((a.push(x), x.dispose)) c.push({ name: x.name, dispose: x.dispose })
      } else if (x.dispose) c.push({ name: x.name, dispose: x.dispose })
      if (x.derive) l.push(x.derive)
      if (x.request?.before || x.request?.after || x.request?.onError) i.push(x)
    }
    let p = null
    if (a.length > 0) {
      let x = {},
        w = []
      ;(c.push({
        name: "@bunnyts/core:sub-app-decorate",
        scope: "scoped",
        async context(R) {
          try {
            for (let T of a) {
              let I = await T.context(R)
              if (I && typeof I === "object") (cr(x, I), ua(I, w))
            }
          } catch (T) {
            throw (await ur(w), (w.length = 0), T)
          }
          return {}
        },
        async dispose() {
          ;(await ur(w), (w.length = 0))
        },
      }),
        (p = Ox(x)))
    }
    let f = l.length > 0 ? Bx(l) : null,
      h = new Set()
    if (t !== "") {
      for (let x of e.routeList) if (x.path === "/*") h.add(x.method)
    }
    let y = [],
      g = (x, w) => {
        let R = w === x.path ? x : { ...x, path: w },
          T = []
        if (p !== null) T.push(p)
        if (f !== null) T.push(f)
        for (let H of i) T.push(Dx(H, R))
        let I = T.length > 0 ? He(x, T, w) : x
        y.push(He(I, n, w))
      }
    for (let x of e.routeList) {
      let w = r(t, x.path)
      if ((g(x, w), x.path === "/" && w !== "/" && h.has(x.method))) g(x, `${w}/`)
    }
    return { routes: y, rootPlugins: c }
  }
  function Ox(e) {
    return Fe(({ ctx: n, next: r }) => (cr(n, e), r()), "@bunnyts/core:decorate")
  }
  function cr(e, t) {
    let n = t,
      r = Object.keys(n)
    for (let i = 0; i < r.length; i++) {
      let a = r[i]
      e[a] = n[a]
    }
    let o = Object.getOwnPropertySymbols(n)
    for (let i = 0; i < o.length; i++) {
      let a = o[i]
      if (Object.prototype.propertyIsEnumerable.call(n, a)) e[a] = n[a]
    }
  }
  function Bx(e) {
    return Fe(({ req: n, ctx: r, next: o }) => {
      let i = Rs(),
        a = r
      for (let l = 0; l < e.length; l++) {
        let c = e[l]({ ctx: r, env: i, req: n })
        if (U(c)) return Nx(c, e, l + 1, a, r, i, n, o)
        if (c && typeof c === "object") cr(a, c)
      }
      return o()
    }, "@bunnyts/core:derive")
  }
  async function Nx(e, t, n, r, o, i, a, l) {
    let c = await e
    if (c && typeof c === "object") cr(r, c)
    for (let p = n; p < t.length; p++) {
      let f = await t[p]({ ctx: o, env: i, req: a })
      if (f && typeof f === "object") cr(r, f)
    }
    return l()
  }
  function Dx(e, t) {
    let n = e.request?.before,
      r = e.request?.after,
      o = e.request?.onError,
      i = (c, p, f, h) => {
        if (!o) throw f
        try {
          let y = o({ req: c, ctx: p, error: f, route: h })
          if (U(y))
            return Promise.resolve(y).then(
              () => {
                throw f
              },
              (g) => {
                throw (console.error("bunny: onError hook failed", g), f)
              },
            )
        } catch (y) {
          console.error("bunny: onError hook failed", y)
        }
        throw f
      },
      a = (c, p, f, h) => {
        if (!r) return f
        let y = f instanceof Response ? f : dt(f, !1),
          g = r({ req: c, ctx: p, res: y, route: h })
        return U(g) ? Promise.resolve(g).then(() => y) : y
      }
    return Fe(({ req: c, ctx: p, path: f, next: h }) => {
      let y = f === t.path ? t : { ...t, path: f },
        g = () => {
          let x
          try {
            x = h()
          } catch (w) {
            return i(c, p, w, y)
          }
          if (U(x))
            return Promise.resolve(x)
              .then((w) => a(c, p, w, y))
              .catch((w) => i(c, p, w, y))
          try {
            let w = a(c, p, x, y)
            if (U(w)) return Promise.resolve(w).catch((R) => i(c, p, R, y))
            return w
          } catch (w) {
            return i(c, p, w, y)
          }
        }
      if (!n) return g()
      try {
        let x = n({ req: c, ctx: p, route: y })
        if (U(x))
          return Promise.resolve(x).then(
            () => g(),
            (w) => i(c, p, w, y),
          )
      } catch (x) {
        return i(c, p, x, y)
      }
      return g()
    }, e.name)
  }
  function _n(e) {
    return {
      name: "@bunnyts/core:decorate",
      scope: "scoped",
      context(t) {
        return e(t)
      },
    }
  }
  function Tn(e) {
    return {
      name: "@bunnyts/core:derive",
      scope: "scoped",
      derive(t) {
        return e(t)
      },
    }
  }
  class et {
    #t
    #e = []
    #n = []
    #r = {}
    #s = []
    constructor(e = "") {
      this.#t = En(e)
    }
    add(...e) {
      for (let t of e)
        this.#e.push({
          route: { ...t, path: we(this.#t, t.path), meta: { ...this.#r, ...t.meta } },
          middleware: [...this.#n],
        })
      return this
    }
    use(e) {
      this.#n.push(e)
      for (let t of this.#e) t.middleware.push(e)
      return this
    }
    meta(e) {
      Object.assign(this.#r, e)
      for (let t of this.#e) t.route = { ...t.route, meta: { ...e, ...t.route.meta } }
      return this
    }
    prefix(e) {
      return new et(we(this.#t, e))
    }
    merge(e) {
      for (let t of e.toRouteGroup().routes)
        this.#e.push({ route: { ...t, meta: { ...this.#r, ...t.meta } }, middleware: [...this.#n] })
      return this
    }
    lazy(e) {
      return (this.#s.push(e), this)
    }
    async resolve() {
      for (let e of this.#s) {
        let t = await e(),
          n = t instanceof et ? t : t.default
        ;(await n.resolve(), this.merge(n))
      }
    }
    toRouteGroup() {
      return {
        prefix: this.#t,
        routes: this.#e.map((e) => He(e.route, e.middleware, e.route.path)),
      }
    }
    build() {
      return this.toRouteGroup()
    }
    async call(e, t, n = {}) {
      let { routes: r } = this.toRouteGroup(),
        o = we("", t),
        i = r.find((p) => p.method === e.toUpperCase() && p.path === o)
      if (!i) throw Error(`group.call: no route ${e} ${o}`)
      let a =
          n.req ??
          new Request(`http://local${o}`, {
            method: e,
            ...(n.headers !== void 0 && { headers: n.headers }),
          }),
        l = new xe(a, n.params ?? {}, Dt({}), n.body)
      if (n.query !== void 0) l.setParsedQuery(n.query)
      if (n.headers !== void 0) l.setParsedHeaders(n.headers)
      let c = await i.handler(l)
      return c instanceof Response ? l.applyResponseSideEffects(c) : c
    }
  }
  function u1(e = "") {
    return new et(e)
  }
  function l1(e) {
    return new et().lazy(e)
  }
  function En(e) {
    if (e === "" || e === "/") return ""
    let t = e.startsWith("/") ? e : `/${e}`
    if (t.endsWith("/")) t = t.slice(0, -1)
    return t
  }
  function we(e, t) {
    let n = e === "" || e === "/" ? "" : e,
      r = t === "" || t === "/" ? "" : t.startsWith("/") ? t : `/${t}`
    if (n === "" && r === "") return "/"
    if (n === "") return r
    if (r === "") return n
    return `${n}${r}`
  }
  function Ts(e, t = "") {
    let n = new et(t)
    return (c1(e, n), n)
  }
  function c1(e, t, n = []) {
    for (let [r, o] of Object.entries(e)) {
      let i = [...n, r]
      if (In(o)) t.add({ ...o, clientPath: i })
      else c1(o, t, i)
    }
  }
  function In(e) {
    return (
      typeof e === "object" &&
      e !== null &&
      typeof e.method === "string" &&
      typeof e.path === "string" &&
      typeof e.handler === "function" &&
      typeof e.kind === "string"
    )
  }
  var ga = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"]
  function p1(e) {
    if (typeof e !== "string" || !e.startsWith("/"))
      throw Error(`bunny: mount() needs a prefix that starts with "/" (got ${JSON.stringify(e)}).`)
    if (/[*:?#]/.test(e))
      throw Error(
        `bunny: mount() needs a static prefix, without "*", ":", "?" or "#" (got ${JSON.stringify(e)}).`,
      )
    let t = e.replace(/\/+$/, "")
    return t === "" ? "/" : t
  }
  function f1(e) {
    if (typeof e === "function") return e
    if (e !== null && typeof e === "object" && typeof e.fetch === "function")
      return (t) => e.fetch(t)
    throw Error(
      "bunny: mount() needs a function `(req) => Response` or an object with `fetch(req)`.",
    )
  }
  function Lx(e, t) {
    for (let n = e.length - 1; n >= 0; n--) {
      if (e.charCodeAt(n) !== 47) continue
      if (wn(e.slice(n + 1)) === t) return e.slice(n).replace(/^\/+/, "/")
    }
    return `/${t.split("/").map(encodeURIComponent).join("/")}`.replace(/^\/+/, "/")
  }
  function ya(e, t, n) {
    let r = n.trustForwardedHeaders === !0
    if (t === null && r) return e
    let o = e.url
    if (t !== null) ((o = new URL(e.url)), (o.pathname = t))
    let i = new Request(o, e),
      a = rn(e)
    if (a !== null) Ft(i, a)
    if (!r) {
      let l = rn(e, n.clientIp)
      if (l === null) i.headers.delete("x-forwarded-for")
      else i.headers.set("x-forwarded-for", l)
      ;(i.headers.delete("x-real-ip"), i.headers.delete("forwarded"))
    }
    return i
  }
  function ka(e, t, n) {
    if (t.stripPrefix === !1) return ({ req: r }) => e(ya(r, null, t))
    if (n) return ({ req: r }) => e(ya(r, "/", t))
    return ({ req: r, url: o, params: i }) => {
      let a = i["*"],
        l = a === void 0 ? "/" : Lx(o.pathname, a)
      return e(ya(r, l, t))
    }
  }
  var Es = { body: Rn },
    xa = (e) => new ve("GET", e),
    Mx = (e) => new ve("HEAD", e),
    jx = (e) => new ve("OPTIONS", e),
    d1 = (e) => new ve("POST", e, void 0, Es),
    Fx = (e) => new ve("PUT", e, void 0, Es),
    h1 = (e) => new ve("PATCH", e, void 0, Es),
    m1 = (e) => new ve("DELETE", e, void 0, Es)
  var Hx = async (e) => {
    let t = await e()
    return t && typeof t === "object" && "default" in t ? t.default : t
  }
  function y1(e, t) {
    if (!Number.isFinite(t) || t < 0)
      throw Error(`route.${e}(${t}): must be a non-negative finite number`)
  }
  class ve {
    #t
    #e
    #n
    #r
    constructor(e, t, n = { meta: {}, middleware: [] }, r) {
      ;((this.#t = e), (this.#e = t), (this.#n = n), (this.#r = r))
    }
    #s(e) {
      return new ve(this.#t, this.#e, { ...this.#n, ...e }, this.#r)
    }
    #o(e) {
      return this.#s({ meta: { ...this.#n.meta, ...e } })
    }
    params(e) {
      return this.#s({ params: e })
    }
    query(e) {
      return this.#s({ query: e })
    }
    body(e) {
      return this.#s({ body: e })
    }
    headers(e) {
      return this.#s({ headers: e })
    }
    meta(e) {
      return this.#o(e)
    }
    deprecated(e = !0) {
      let t =
          typeof e === "boolean"
            ? e
            : {
                ...(e.reason !== void 0 && { reason: e.reason }),
                ...(e.sunset !== void 0 && {
                  sunset: e.sunset instanceof Date ? e.sunset.toUTCString() : e.sunset,
                }),
              },
        n = { ...this.#n.meta.headers }
      if (typeof t === "object" && t.sunset) n.Sunset = t.sunset
      else if (t) n.Deprecation = "true"
      return this.#o({ deprecated: t, headers: n })
    }
    version(e) {
      return this.#o({ version: e })
    }
    example(e) {
      return this.#o({ examples: [...(this.#n.meta.examples ?? []), e] })
    }
    timeout(e) {
      return (y1("timeout", e), this.#o({ timeoutMs: e }))
    }
    bodyLimit(e) {
      return (y1("bodyLimit", e), this.#o({ bodyLimitBytes: e }))
    }
    rawBody() {
      return this.#o({ rawBody: !0 })
    }
    staticResponse(e) {
      let t = () => e.clone()
      return this.#i(t, e)
    }
    staticJson(e, t = 200) {
      return this.staticResponse(new Response(JSON.stringify(e), { status: t, headers: Qt() }))
    }
    actionable() {
      return this.#o({ action: !0 })
    }
    use(e) {
      return this.#s({ middleware: [...this.#n.middleware, e] })
    }
    derive(e) {
      let t = async ({ req: n, ctx: r, params: o, input: i, next: a }) => {
        let l = i instanceof xe ? i : new xe(n, o, r, void 0, r),
          c = await e(l)
        if (c && typeof c === "object") Object.assign(r, c)
        return a()
      }
      return this.#s({ middleware: [...this.#n.middleware, Fe(t, "@bunnyts/core:derive")] })
    }
    responses(e) {
      return this.#s({ responses: { ...this.#n.responses, ...e } })
    }
    throws(e) {
      return this.#s({ throws: { ...this.#n.throws, ...e } })
    }
    errors(e) {
      return this.#s({ errors: { ...this.#n.errors, ...e } })
    }
    handle(e) {
      return this.#i(e)
    }
    #i(e, t) {
      let { middleware: n, ...r } = this.#n,
        o = n.length > 0,
        i = o ? la(n, e, this.#e) : e,
        a = o
          ? n
              .map((l) => ca(l) ?? (t ? l.name || "middleware" : void 0))
              .filter((l) => typeof l === "string")
          : []
      return {
        ...r,
        method: this.#t,
        path: this.#e,
        handler: i,
        ...(a.length > 0 && { middlewareTags: a }),
        ...(this.#r !== void 0 && { capabilities: this.#r }),
        ...(t !== void 0 && !o ? { kind: "static", staticResponse: t } : { kind: "fn" }),
      }
    }
  }
  var ba = "0.1.0",
    wa = "__bunnyBuilder__",
    An = Symbol.for("@bunnyts/core/plugin-extend"),
    qx = { body: Rn },
    $x = { ws: bs }
  class Pn {
    __bunnyBuilder__ = !0
    #t
    #e
    #n = []
    #r = []
    #s = []
    #o
    #i
    #l
    #c = 0
    constructor(e = {}) {
      if (
        ((this.#e = e),
        (this.#t = En(e.prefix ?? "")),
        (this.#o = e.security ? { ...e.security } : {}),
        e.env)
      )
        this.#r.push(qt(e.env))
    }
    get prefix() {
      return this.#t
    }
    get server() {
      return this.#l
    }
    get name() {
      return this.#e.name ?? "bunny"
    }
    get routeList() {
      return this.build().routeList
    }
    get routes() {
      return this.build().routes
    }
    get websocket() {
      return this.build().websocket
    }
    fetch = (e, t) => this.build().fetch(e, t)
    get port() {
      return this.#e.port ?? Number(process.env.PORT ?? 3e3)
    }
    get hostname() {
      return this.#e.hostname ?? "0.0.0.0"
    }
    get idleTimeout() {
      return this.#e.idleTimeout ?? 10
    }
    get maxRequestBodySize() {
      return this.#e.maxRequestBodySize ?? os(this.build())
    }
    get reusePort() {
      return this.#e.reusePort
    }
    get http2() {
      return this.#e.http2
    }
    get http3() {
      return this.#e.http3
    }
    get tls() {
      return this.#e.tls
    }
    get development() {
      return this.#e.development
    }
    get(e, t, n) {
      return this.#u("GET", e, t, n)
    }
    post(e, t, n) {
      return this.#u("POST", e, t, n)
    }
    put(e, t, n) {
      return this.#u("PUT", e, t, n)
    }
    patch(e, t, n) {
      return this.#u("PATCH", e, t, n)
    }
    delete(e, t, n) {
      return this.#u("DELETE", e, t, n)
    }
    head(e, t, n) {
      return this.#u("HEAD", e, t, n)
    }
    options(e, t, n) {
      return this.#u("OPTIONS", e, t, n)
    }
    all(e, t, n) {
      for (let r of ga) this.#u(r, e, t, n)
      return this
    }
    mount(e, t, n = {}) {
      let r = p1(e),
        o = f1(t),
        i = {
          rawBody: !0,
          meta: {
            internal: !0,
            ...n.meta,
            ...(n.timeoutMs !== void 0 && { timeoutMs: n.timeoutMs }),
          },
          ...(n.use !== void 0 && { use: n.use }),
          ...(n.bodyLimitBytes !== void 0 && { bodyLimitBytes: n.bodyLimitBytes }),
        },
        a = ka(o, n, !0),
        l = ka(o, n, !1),
        c = we(this.#t, r),
        p = [[`${c === "/" ? "" : c}/*`, l]]
      if ((p.push([c, a]), c !== "/")) p.push([`${c}/`, a])
      for (let f of ga) for (let [h, y] of p) this.#d(f, h, i, y)
      return this
    }
    ws(e, t) {
      this.#a()
      let n = we(this.#t, e),
        r = new ve("GET", n, void 0, $x)
      if (t.params) r = r.params(t.params)
      if (t.query) r = r.query(t.query)
      if (t.headers) r = r.headers(t.headers)
      if (t.use) for (let p of t.use) r = r.use(p)
      r = r.meta({ internal: !0, ...t.meta })
      let o = t.allowedOrigins ? new Set(t.allowedOrigins) : null,
        i = t.allowAnyOrigin === !0,
        a = t.message ?? null,
        l = t.subprotocols,
        c = ({ req: p, params: f, query: h, headers: y, ctx: g }) => {
          Lc(p, o, i)
          let x = Dc(p)
          if (!x)
            throw new j({
              status: 426,
              code: "ws_upgrade_required",
              message: "WebSocket upgrade required.",
              why: "This endpoint requires a WebSocket upgrade via Bun.serve.",
              fix: "Connect with a WebSocket client to a live server started via `.listen()` or `Bun.serve`.",
            })
          let w = Mc(p, l),
            R = {
              req: p,
              params: f,
              query: h,
              headers: y,
              ctx: g,
              messageSchema: a,
              maxJsonDepth: this.#o.maxJsonDepth ?? Qe.maxJsonDepth,
              rejectProtoKeys: this.#o.rejectProtoKeys ?? Qe.rejectProtoKeys,
              ...(t.open && { open: t.open }),
              ...(t.onMessage && { onMessage: t.onMessage }),
              ...(t.drain && { drain: t.drain }),
              ...(t.close && { close: t.close }),
              ...(t.error && { error: t.error }),
            }
          if (
            !x.upgrade(p, {
              data: R,
              ...(w !== void 0 && { headers: { "sec-websocket-protocol": w } }),
            })
          )
            throw new j({
              status: 426,
              code: "ws_upgrade_required",
              message: "WebSocket upgrade failed.",
              why: "The request did not include valid WebSocket upgrade headers.",
              fix: "Connect using a standard WebSocket client (`new WebSocket(...)`).",
            })
          return new Response(null, { status: 204 })
        }
      return (this.#n.push(He(r.handle(c), this.#s.slice(), n)), this)
    }
    router(e) {
      return (this.#a(), this.#p(Ts(e, "").toRouteGroup()))
    }
    use(e, t) {
      if (t === void 0 && Wx(e)) return e(this)
      if ((this.#a(), typeof e === "string")) {
        if (!(t instanceof Pn) && !g1(t))
          throw Error("Bunny.use(prefix, sub): the second argument must be a BunnyTS instance.")
        return this.#m(t, En(e))
      }
      let n = e
      if (n instanceof Pn || g1(n)) return this.#m(n, "")
      if (n instanceof et) return this.#p(n.toRouteGroup())
      if (Ux(n)) return this.#p(n)
      if (In(n)) return this.#f([n])
      if (Array.isArray(n) && n.every(In)) return this.#f(n)
      if (Vx(n)) return (this.#r.push(n), this)
      if (typeof n === "function") return (this.#s.push(n), this)
      if (typeof n === "object" && n !== null) return this.#y(n)
      throw Error(
        "Bunny.use: unsupported argument. Accepts BunnyTS sub-app, GroupBuilder, RouteGroup, Route(s), BunnyPlugin, Middleware, or ESM namespace.",
      )
    }
    plugin(e) {
      return (this.#a(), this.#r.push(e), this)
    }
    decorate(e) {
      return (this.#a(), this.#r.push(_n(e)), this)
    }
    derive(e) {
      return (this.#a(), this.#r.push(Tn(e)), this)
    }
    env(e) {
      this.#a()
      let t = this.#r.findIndex((r) => r.name === on),
        n = qt(e)
      if (t >= 0) this.#r[t] = n
      else this.#r.unshift(n)
      return this
    }
    security(e) {
      return (this.#a(), (this.#o = { ...this.#o, ...e }), this)
    }
    build() {
      if (this.#i) return this.#i
      let e = {
        routes: this.#n,
        plugins: this.#r,
        ...(this.#e.formatError && { formatError: this.#e.formatError }),
        ...(this.#e.websocket && { websocket: this.#e.websocket }),
        security: this.#o,
      }
      return ((this.#i = Sn(e)), this.#i)
    }
    ready() {
      return this.build().ready()
    }
    listen(e) {
      let t = this.build()
      if (process.env.BUNNY_SKIP_LISTEN) return this
      let n = typeof e === "number" ? { port: e } : (e ?? {}),
        r = ++this.#c
      return (
        t1({
          owner: this,
          built: t,
          defaults: this.#k(),
          opts: n,
          startup: n.startup ?? this.#e.startup ?? "strict",
          isActive: () => this.#c === r,
          onServer: (o) => {
            this.#l = o
          },
        }),
        (this.stop = (o = !0) => this.close(o)),
        this
      )
    }
    async close(e = !0, t) {
      this.#c++
      let n = this.#l
      ;(delete this.stop, (this.#l = void 0), await e1(this, n, e, t), await this.#i?.dispose())
    }
    [Symbol.asyncDispose]() {
      return this.close()
    }
    #k() {
      return {
        name: this.name,
        version: ba,
        ...(this.#e.port !== void 0 && { port: this.#e.port }),
        ...(this.#e.hostname !== void 0 && { hostname: this.#e.hostname }),
        ...(this.#e.idleTimeout !== void 0 && { idleTimeout: this.#e.idleTimeout }),
        ...(this.#e.development !== void 0 && { development: this.#e.development }),
        ...(this.#e.http2 !== void 0 && { http2: this.#e.http2 }),
        ...(this.#e.http3 !== void 0 && { http3: this.#e.http3 }),
        ...(this.#e.tls !== void 0 && { tls: this.#e.tls }),
        ...(this.#e.reusePort !== void 0 && { reusePort: this.#e.reusePort }),
        ...(this.#e.maxRequestBodySize !== void 0 && {
          maxRequestBodySize: this.#e.maxRequestBodySize,
        }),
        ...(this.#e.websocket !== void 0 && { websocket: this.#e.websocket }),
        ...(this.#o.bodyLimitBytes !== void 0 && { bodyLimitBytes: this.#o.bodyLimitBytes }),
      }
    }
    #a() {
      ;(this.#c++, (this.#i = void 0))
    }
    #u(e, t, n, r) {
      return this.#d(e, we(this.#t, t), n, r)
    }
    #d(e, t, n, r) {
      if ((this.#a(), typeof n === "string" && r === void 0)) {
        let c = this.#h(e, t).staticResponse(
          new Response(n, {
            status: 200,
            headers: { "content-type": "text/plain; charset=utf-8" },
          }),
        )
        return (this.#n.push(this.#s.length > 0 ? He(c, this.#s.slice(), t) : c), this)
      }
      let o = r !== void 0 ? n : void 0,
        i = r ?? n,
        a = this.#h(e, t, o?.rawBody === !0 || o?.meta?.rawBody === !0)
      if (o) {
        if (o.params) a = a.params(o.params)
        if (o.query) a = a.query(o.query)
        if (o.body) a = a.body(o.body)
        if (o.headers) a = a.headers(o.headers)
        if (o.meta) a = a.meta(o.meta)
        if (o.responses) a = a.responses(o.responses)
        if (o.bodyLimitBytes !== void 0) a = a.bodyLimit(o.bodyLimitBytes)
        if (o.rawBody) a = a.rawBody()
        if (o.throws) a = a.throws(o.throws)
        if (o.errors) a = a.errors(o.errors)
        if (o.use) for (let c of o.use) a = a.use(c)
      }
      let l = a.handle(i)
      return (this.#n.push(this.#s.length > 0 ? He(l, this.#s.slice(), t) : l), this)
    }
    #h(e, t, n = !1) {
      return new ve(e, t, void 0, nr(e) || n ? qx : void 0)
    }
    #m(e, t) {
      let n = a1(e.build(), we(this.#t, t), this.#s.slice(), we)
      if (n.rootPlugins.length > 0) this.#r.push(...n.rootPlugins)
      return (this.#n.push(...n.routes), this)
    }
    #p(e) {
      return this.#f(e.routes)
    }
    #f(e) {
      for (let t of e) this.#n.push(this.#g(t, ""))
      return this
    }
    #y(e) {
      for (let t of Object.values(e))
        if (In(t)) this.#n.push(this.#g(t, ""))
        else if (t && typeof t === "object" && !Array.isArray(t)) this.#y(t)
      return this
    }
    #g(e, t) {
      let n = we(we(this.#t, t), e.path)
      return He(e, this.#s.slice(), n)
    }
  }
  function k1(e) {
    return new Pn(e)
  }
  function Ux(e) {
    return (
      typeof e === "object" && e !== null && typeof e.prefix === "string" && Array.isArray(e.routes)
    )
  }
  function Vx(e) {
    return typeof e === "object" && e !== null && typeof e.name === "string" && !In(e)
  }
  function g1(e) {
    return typeof e === "object" && e !== null && e[wa] === !0 && typeof e.build === "function"
  }
  function Wx(e) {
    return typeof e === "function" && An in e && e[An] === !0
  }
  function x1(e, t, n = {}) {
    let r = En(e) || "/",
      o = n.name ?? r.replace(/\//g, ""),
      i = [],
      a = (c, p, f, h, y) => {
        i.push(
          c
            .meta({
              name: `${o}.${p}`,
              tags: [o],
              ...(n.mcp && { mcp: { description: `${f} (${o})` } }),
            })
            .handle((g) =>
              h({
                params: g.params,
                body: y ? g.body : void 0,
                req: g.req,
                get url() {
                  return g.url
                },
                cookies: g.cookies,
                get responseHeaders() {
                  return g.responseHeaders
                },
                ctx: g.ctx,
              }),
            ),
        )
      },
      l = we(r, ":id")
    if (t.list) a(xa(r), "list", "List", t.list, !1)
    if (t.get) a(xa(l), "get", "Get", t.get, !1)
    if (t.create) a(d1(r), "create", "Create", t.create, !0)
    if (t.update) a(h1(l), "update", "Update", t.update, !0)
    if (t.remove) a(m1(l), "remove", "Remove", t.remove, !1)
    return i
  }
  function b1(e, t) {
    let n = t.toLowerCase(),
      r = e.toLowerCase()
    if (!r.includes(n) && !r.includes("*")) return !1
    let o = !1
    for (let i of r.split(",")) {
      let [a, ...l] = i.split(";"),
        c = a.trim()
      if (c !== n && c !== "*") continue
      let p = l.map((h) => h.trim()).find((h) => h.startsWith("q=")),
        f = p === void 0 || Number(p.slice(2)) > 0
      if (c === n) return f
      o = f
    }
    return o
  }
  function w1(e, t = {}) {
    if (e.includes("\x00") || (!t.allowTraversal && Jx(e)))
      throw new j({
        status: 400,
        code: "path_traversal",
        message: "Refusing to serve a path containing '..' segments or null bytes.",
        why: "Path traversal and null-byte truncation are common file-serving attacks; BunnyTS rejects them at the file helper.",
        fix: "Pass `allowTraversal: true` only when serving from a sandboxed prefix you control.",
      })
    return Bun.file(e, t.type ? { type: t.type } : void 0)
  }
  function Jx(e) {
    for (let t of e.replace(/\\/g, "/").split("/")) if (t === "..") return !0
    return !1
  }
  var v1 = null,
    Gx = 128
  function va(e) {
    if (e.length === 0 || e.length > Gx) return !1
    for (let t = 0; t < e.length; t++) {
      let n = e.charCodeAt(t)
      if (n <= 32 || n >= 127 || n === 34 || n === 39 || n === 92) return !1
    }
    return !0
  }
  function Ra() {
    return typeof Bun < "u" && typeof Bun.randomUUIDv7 === "function"
      ? Bun.randomUUIDv7()
      : crypto.randomUUID()
  }
  function R1(e, t = "x-request-id") {
    let n = e.headers.get(t)
    return n !== null && va(n) ? n : Ra()
  }
  function S1(e, t) {
    ;(v1 ??= new WeakMap()).set(e, t)
  }
  function _1(e) {
    if (typeof e !== "object" || e === null) return
    let t = v1?.get(e)
    if (t !== void 0) return t
    let n = e.requestId
    return typeof n === "string" && n.length > 0 ? n : void 0
  }
  var T1 = "application/problem+json; charset=utf-8",
    zx = null
  function Sa() {
    return (zx ??= new Headers({ "content-type": T1, ...ft }))
  }
  var E1 = {
    400: "Bad Request",
    401: "Unauthorized",
    402: "Payment Required",
    403: "Forbidden",
    404: "Not Found",
    405: "Method Not Allowed",
    406: "Not Acceptable",
    408: "Request Timeout",
    409: "Conflict",
    410: "Gone",
    413: "Payload Too Large",
    415: "Unsupported Media Type",
    422: "Unprocessable Content",
    426: "Upgrade Required",
    429: "Too Many Requests",
    500: "Internal Server Error",
    501: "Not Implemented",
    502: "Bad Gateway",
    503: "Service Unavailable",
    504: "Gateway Timeout",
  }
  function Xx(e, t) {
    if (!t || !e) return "about:blank"
    return `${t.replace(/\/+$/, "")}/${encodeURIComponent(e)}`
  }
  function I1(e = {}) {
    let { typeBase: t, includeInstance: n = !0 } = e
    return (r, o) => {
      let i = { type: Xx(r.code, t), title: r.message || E1[r.status] || "Error", status: r.status }
      if (r.why !== void 0) i.detail = r.why
      if (n && o !== void 0) i.instance = tr(o.url, o.url.indexOf("?"))
      if (r.code !== void 0) i.code = r.code
      if (r.fix !== void 0) i.fix = r.fix
      if (r.links !== void 0) i.links = r.links
      if (r.details !== void 0) i.details = r.details
      return new Response(JSON.stringify(i), { status: r.status, headers: Sa() })
    }
  }
  function A1(e, t = {}) {
    let n = {
      ...(t.extensions ?? {}),
      type: t.type ?? "about:blank",
      title: t.title ?? E1[e] ?? "Error",
      status: e,
    }
    if (t.detail !== void 0) n.detail = t.detail
    if (t.instance !== void 0) n.instance = t.instance
    if (t.code !== void 0) n.code = t.code
    if (t.fix !== void 0) n.fix = t.fix
    if (!t.headers) return new Response(JSON.stringify(n), { status: e, headers: Sa() })
    let r = new Headers(Sa())
    return (
      Yt(new Headers(t.headers), r),
      r.set("content-type", T1),
      new Response(JSON.stringify(n), { status: e, headers: r })
    )
  }
  var Kx = "Request body exceeded maxRequestBodySize"
  function _a(e) {
    if (e instanceof j) return e.status
    if (e instanceof Pe || e instanceof Ae) return 400
    if (e instanceof Error && e.message === Kx) return 413
    return 500
  }
  function P1(e) {
    let t = _a(e)
    return t >= 400 && t < 500
  }
  function fr(e) {
    return Bun.hash.xxHash3(e).toString(16)
  }
  function C1(e) {
    return `"${fr(e)}"`
  }
  function O1(e, t) {
    let n = Buffer.from(e),
      r = Buffer.from(t)
    if (n.byteLength !== r.byteLength) return !1
    return crypto.timingSafeEqual(n, r)
  }
  function Qx(e) {
    if (e === null) return !1
    let t = e.indexOf(";"),
      n = (t < 0 ? e : e.slice(0, t)).trim().toLowerCase()
    return n === "application/json" || n.endsWith("+json")
  }
  function Ta(e, t, n, r) {
    if (
      (console.error(`bunny: response validation failed for ${t.method} ${t.path} (${n})`, {
        issues: r,
      }),
      e === "throw")
    )
      throw new j({
        status: 500,
        code: "response_validation_failed",
        message: "Internal Server Error",
      })
  }
  async function B1(e, t) {
    let n = await e["~standard"].validate(t)
    if (n.issues && n.issues.length > 0)
      return { ok: !1, issues: n.issues.map((r) => ({ path: Ze(r), message: r.message })) }
    return { ok: !0, value: n.value }
  }
  function N1(e = {}) {
    let t = e.mode ?? "throw"
    return {
      name: "@bunnyts/core:validate-responses",
      scope: "scoped",
      transformRoute(n) {
        let r = n.responses
        if (!r || Object.keys(r).length === 0) return n
        let o = n.handler,
          { staticResponse: i, ...a } = n
        return {
          ...a,
          kind: "fn",
          handler: async (l) => {
            let c = await o(l)
            if (c instanceof Response) {
              if (c.status === 204 || c.status === 304 || l.req.method === "HEAD") return c
              let y = r[c.status]
              if (!y) return c
              if (!Qx(c.headers.get("content-type"))) return c
              let g
              try {
                g = await c.clone().json()
              } catch {
                return (
                  Ta(t, n, c.status, [{ path: [], message: "Response body is not valid JSON." }]),
                  c
                )
              }
              let x = await B1(y, g)
              if (!x.ok) return (Ta(t, n, c.status, x.issues), c)
              let w = new Headers()
              return (
                Yt(c.headers, w),
                w.delete("content-length"),
                new Response(JSON.stringify(x.value), {
                  status: c.status,
                  statusText: c.statusText,
                  headers: w,
                })
              )
            }
            if (
              c !== null &&
              typeof c === "object" &&
              (c instanceof ReadableStream || c instanceof Blob || typeof c.stream === "function")
            )
              return c
            let p = c === void 0 || c === null ? 204 : 200,
              f = r[p]
            if (!f) return c
            let h = await B1(f, c)
            if (!h.ok) return (Ta(t, n, p, h.issues), c)
            return h.value
          },
        }
      },
    }
  }
  async function Is(e, t) {
    let n = Ye(e),
      r = t.path.startsWith("/") ? t.path : `/${t.path}`,
      o = t.params
        ? r.replace(/:([A-Za-z0-9_]+)/g, (g, x) => {
            let w = t.params !== void 0 && Object.hasOwn(t.params, x) ? t.params[x] : void 0
            if (w === void 0)
              throw new j({
                status: 400,
                code: "missing_path_param",
                message: `invoke: missing path param :${x}`,
              })
            if (w === "" || w === "." || w === "..")
              throw new j({
                status: 400,
                code: "invalid_path_param",
                message: `Path param :${x} cannot be empty, ".", or ".."`,
              })
            return encodeURIComponent(w)
          })
        : r,
      i = new URL(`http://local${o}`)
    if (t.query) {
      for (let [g, x] of Object.entries(t.query))
        for (let w of Array.isArray(x) ? x : [x])
          if (w !== void 0)
            i.searchParams.append(g, w instanceof Date ? w.toISOString() : String(w))
    }
    let a = new Headers(t.headers),
      l = nr(t.method) ? Yx(t.body, a) : void 0,
      c = new Request(i, { method: t.method, headers: a, ...(l !== void 0 && { body: l }) })
    if (t.clientIp !== void 0) Ft(c, t.clientIp)
    let p = await (t.ctx === void 0 ? n.fetch(c) : tc(c, t.ctx, () => n.fetch(c))),
      f = await p.text(),
      h = (p.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase(),
      y = h === "application/json" || h.endsWith("+json") ? (f === "" ? null : JSON.parse(f)) : f
    return { status: p.status, data: y, headers: p.headers }
  }
  function Yx(e, t) {
    if (e === void 0) return
    if (e instanceof FormData) return (t.delete("content-type"), e)
    if (e instanceof URLSearchParams || e instanceof Blob || e instanceof ReadableStream) return e
    if (e instanceof ArrayBuffer || ArrayBuffer.isView(e)) {
      if (!t.has("content-type")) t.set("content-type", "application/octet-stream")
      return e
    }
    if (typeof e === "string" && t.has("content-type")) return e
    if (!t.has("content-type")) t.set("content-type", "application/json")
    return JSON.stringify(e)
  }
  function L1(e, t = {}) {
    let n = Ye(e).config,
      r = [...(n.plugins ?? [])]
    if (t.plugins) {
      let { skip: o = [], replace: i = {}, add: a = [] } = t.plugins
      r = r
        .filter((l) => !o.includes(l.name))
        .map((l) => i[l.name] ?? l)
        .concat(a)
    }
    if (t.env !== void 0) {
      let o = r.findIndex((i) => i.name === on)
      if (o >= 0) {
        let i = r[o].envConfig
        r[o] = qt({ ...i, source: { ...(i?.source ?? process.env), ...t.env } })
      } else r.unshift(qt({ source: { ...process.env, ...t.env } }))
    }
    for (let o of D1(t.decorate)) r.push(_n(o))
    for (let o of D1(t.derive)) r.push(Tn(o))
    return Sn({ ...n, plugins: r })
  }
  var D1 = (e) => (e === void 0 ? [] : Array.isArray(e) ? e : [e])
  var dr = { kind: "unknown" }
  function As(e) {
    return Array.isArray(e) ? e : Ye(e).routeList
  }
  function Ps(e) {
    let t = e.meta,
      n = e.throws
        ? Object.keys(e.throws)
            .map((o) => Number(o))
            .filter((o) => Number.isFinite(o))
        : void 0,
      r
    if (e.responses) {
      r = {}
      for (let o in e.responses) r[o] = dr
    }
    return {
      method: e.method,
      path: e.path,
      tags: t.tags ?? [],
      ...(t.name !== void 0 && { name: t.name }),
      ...(t.mcp !== void 0 && { mcp: t.mcp }),
      ...(t.action !== void 0 && { action: Boolean(t.action) }),
      ...(t.internal !== void 0 && { internal: t.internal }),
      ...(t.deprecated ? { deprecated: !0 } : {}),
      ...(t.version !== void 0 && { version: t.version }),
      ...(e.params !== void 0 && { params: dr }),
      ...(e.query !== void 0 && { query: dr }),
      ...(e.body !== void 0 && { body: dr }),
      ...(r !== void 0 && { responses: r }),
      ...(n !== void 0 && n.length > 0 && { throws: n }),
      ...(e.errors !== void 0 && { errors: Object.keys(e.errors) }),
    }
  }
  function M1(e) {
    return As(e)
      .filter((t) => !t.meta.internal)
      .map(Ps)
  }
  var Zx = "https://json-schema.org/draft/2020-12/schema",
    j1 = /:([A-Za-z0-9_]+)/g
  function F1(e) {
    let t = []
    for (let n of e.matchAll(j1)) {
      let r = n[1]
      if (!t.includes(r)) t.push(r)
    }
    return t
  }
  function H1(e, t = {}) {
    let n = As(e),
      r = t.openapiVersion ?? "3.1.0",
      o = t.jsonSchemaDialect ?? (r === "3.2.0" ? Zx : void 0),
      i = {}
    for (let a of n) {
      if (a.meta.internal) continue
      let l = a.path.replace(j1, "{$1}"),
        c = F1(a.path),
        p = {}
      for (let y of Object.keys(a.responses ?? { 200: null })) p[y] = { description: "success" }
      let f = a.meta,
        h = {
          responses: p,
          ...(f.name !== void 0 && { operationId: f.name }),
          ...(f.summary !== void 0 && { summary: f.summary }),
          ...(f.description !== void 0 && { description: f.description }),
          ...(f.tags !== void 0 && { tags: f.tags }),
          ...(f.deprecated ? { deprecated: !0 } : {}),
          ...(c.length > 0 && {
            parameters: c.map((y) => ({ name: y, in: "path", required: !0 })),
          }),
          ...(a.body !== void 0 && {
            requestBody: { content: { "application/json": { schema: { type: "object" } } } },
          }),
        }
      ;(i[l] ??= {})[a.method.toLowerCase()] = h
    }
    return {
      openapi: r,
      ...(o !== void 0 && { jsonSchemaDialect: o }),
      info: {
        title: t.title ?? "BunnyTS API",
        version: t.version ?? "0.0.0",
        ...(t.description !== void 0 && { description: t.description }),
      },
      paths: i,
    }
  }
  var eb = {
    unrepresentable: "any",
    override({ zodSchema: e, jsonSchema: t }) {
      if (t !== void 0 && e?._zod?.def?.type === "date")
        ((t.type = "string"), (t.format = "date-time"))
    },
  }
  function hr(e, t, n = "input") {
    for (let o of t) if (o.canHandle(e)) return o.toJsonSchema(e, n)
    let r = e["~standard"]?.jsonSchema?.[n]
    if (!r) return
    try {
      let { $schema: o, ...i } = r({ target: "draft-2020-12", libraryOptions: eb })
      return Object.keys(i).length > 0 ? i : void 0
    } catch {
      return
    }
  }
  function tb(e, t) {
    let n = {},
      r = [],
      o = F1(e.path)
    if (o.length > 0) {
      let i = {}
      for (let a of o) i[a] = { type: "string" }
      ;((n.params = (e.params && hr(e.params, t)) ?? {
        type: "object",
        properties: i,
        required: o,
      }),
        r.push("params"))
    } else if (e.params) n.params = hr(e.params, t) ?? { type: "object" }
    if (e.query) {
      let i = (n.query = hr(e.query, t) ?? { type: "object" })
      if (Array.isArray(i.required) && i.required.length > 0) r.push("query")
    }
    if (e.body) ((n.body = hr(e.body, t) ?? { type: "object" }), r.push("body"))
    return { type: "object", properties: n, ...(r.length > 0 && { required: r }) }
  }
  function q1(e, t = {}) {
    let n = As(e),
      r = t.converters ?? [],
      o = []
    for (let i of n) {
      if (i.meta.internal || !i.meta.mcp) continue
      o.push({
        name: i.meta.name ?? `${i.method.toLowerCase()}_${i.path.replace(/[^a-z0-9]+/gi, "_")}`,
        description: i.meta.mcp.description,
        method: i.method,
        path: i.path,
        inputSchema: tb(i, r),
      })
    }
    return { version: "1.0", tools: o }
  }
  function $1(e, t = {}) {
    let n = As(e),
      r = t.converters ?? [],
      o = (i, a) => {
        let l = hr(i, r, a)
        return l ? { kind: "unknown", jsonSchema: l } : dr
      }
    return {
      version: "1.0",
      routes: n
        .filter((i) => !i.meta.internal)
        .map((i) => {
          let a = Ps(i),
            l = a.responses
          if (i.responses) {
            let c = {}
            for (let [p, f] of Object.entries(i.responses)) c[p] = o(f, "output")
            l = c
          }
          return {
            ...a,
            ...(i.params !== void 0 && { params: o(i.params) }),
            ...(i.query !== void 0 && { query: o(i.query) }),
            ...(i.body !== void 0 && { body: o(i.body) }),
            ...(l !== void 0 && { responses: l }),
            ...(i.clientPath !== void 0 && { clientPath: i.clientPath }),
          }
        }),
    }
  }
  async function U1(e) {
    let t = Ye(e),
      n = []
    for (let r of t.routeList) {
      let o = r.meta.examples
      if (!o || o.length === 0) continue
      for (let i of o) {
        let a = i.output?.status
        try {
          let l = await Is(t, {
              method: r.method,
              path: r.path,
              ...(i.input?.params && { params: i.input.params }),
              ...(i.input?.query && { query: i.input.query }),
              ...(i.input?.body !== void 0 && { body: i.input.body }),
              ...(i.input?.headers && {
                headers: Object.fromEntries(
                  Object.entries(i.input.headers).map(([f, h]) => [f, String(h)]),
                ),
              }),
            }),
            c = a === void 0 ? l.status < 400 : l.status === a,
            p =
              i.output?.body === void 0
                ? !0
                : JSON.stringify(l.data) === JSON.stringify(i.output.body)
          n.push({
            route: r.path,
            method: r.method,
            example: i.name,
            ok: c && p,
            status: l.status,
            ...(a !== void 0 && { expected: a }),
            ...(i.output?.body !== void 0 && { actual: l.data }),
          })
        } catch (l) {
          n.push({
            route: r.path,
            method: r.method,
            example: i.name,
            ok: !1,
            status: 0,
            error: l.message,
          })
        }
      }
    }
    return n
  }
  class mr {
    #t
    #e
    #n
    #r = null
    constructor(e, t) {
      ;((this.#t = e), (this.#e = t))
    }
    get current() {
      return this.#r
    }
    session() {
      return ((this.#n ??= this.#s()), this.#n)
    }
    async require() {
      let e = await this.session()
      if (e === null)
        throw new j({ status: 401, code: "unauthenticated", message: "Sign in to continue." })
      return e
    }
    isFrom(e) {
      return this.#t.key === e
    }
    async #s() {
      return ((this.#r = (await this.#t.lookup(this.#e)) || null), this.#r)
    }
  }
  function nb(e) {
    return V1((t) =>
      t.derive(({ ctx: n, req: r }) => {
        let o = n.auth
        return { auth: o instanceof mr && o.isFrom(e.key) ? o : new mr(e, r) }
      }),
    )
  }
  function V1(e) {
    return Object.assign(e, { [An]: !0 })
  }
  function rb() {
    return Fe(async ({ ctx: t, next: n }) => {
      let r = t.auth
      if (!(r instanceof mr))
        throw Error(
          "requireSession: `ctx.auth` is missing. Fix: add your auth provider to the app first, such as `.use(betterAuth(auth))`.",
        )
      return (await r.require(), n())
    }, "@bunnyts/auth")
  }
  var sb = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    ob = ["content-type", "authorization", "x-request-id"]
  function ib(e) {
    if (e.credentials && e.origin === "*")
      throw Error(
        "cors: credentials=true is incompatible with origin='*'. Why: browsers refuse to send credentials to wildcard origins; this configuration never works. Fix: list the exact origins you trust in `origin: [...]`.",
      )
    if (e.origin === "*" && !e.allowAnyOrigin)
      throw Error(
        "cors: origin='*' is refused by default. Why: wildcard CORS lets every site on the internet read responses from your API. Fix: pass an explicit allow-list (`origin: ['https://app.example.com']`) or a predicate (`origin: (o) => o.endsWith('.example.com')`). If you really want public read access (public docs, OSS metrics, etc.), set `allowAnyOrigin: true` to acknowledge the risk.",
      )
  }
  function ab(e) {
    if (e === "*") return () => "*"
    if (typeof e === "function") return (n) => (e(n) ? n : null)
    let t = new Set(e)
    return (n) => (t.has(n) ? n : null)
  }
  function W1(e) {
    return e.method === "OPTIONS" && e.headers.has("access-control-request-method")
  }
  var ub = null
  function J1() {
    return (ub ??= {
      status: 204,
      headers: new Headers({ vary: "Origin, Access-Control-Request-Headers" }),
    })
  }
  function lb(e) {
    ib(e)
    let t = ab(e.origin),
      n = (e.methods ?? sb).join(", "),
      r = (e.headers ?? ob).join(", "),
      o = e.exposeHeaders?.join(", "),
      i = (e.maxAge ?? 600).toString(),
      a = Boolean(e.credentials),
      l =
        e.origin === "*"
          ? {
              status: 204,
              headers: new Headers({
                vary: "Origin, Access-Control-Request-Headers",
                "access-control-allow-origin": "*",
                "access-control-allow-methods": n,
                "access-control-allow-headers": r,
                "access-control-max-age": i,
              }),
            }
          : null
    return {
      name: "@bunnyts/cors",
      request: {
        preRoute({ req: c }) {
          if (!W1(c)) return
          let p = c.headers.get("origin")
          if (!p) return new Response(null, J1())
          if (l !== null) return new Response(null, l)
          let f = t(p)
          if (!f) return new Response(null, J1())
          let h = new Headers({
            vary: "Origin, Access-Control-Request-Headers",
            "access-control-allow-origin": f,
            "access-control-allow-methods": n,
            "access-control-allow-headers": r,
            "access-control-max-age": i,
          })
          if (a) h.set("access-control-allow-credentials", "true")
          return new Response(null, { status: 204, headers: h })
        },
        onResponse({ req: c, res: p }) {
          if (W1(c)) return
          let f = p.headers
          if (e.origin !== "*") f.append("vary", "Origin")
          let h = c.headers.get("origin")
          if (!h) return
          let y = t(h)
          if (!y) return
          if ((f.set("access-control-allow-origin", y), a))
            f.set("access-control-allow-credentials", "true")
          if (o) f.set("access-control-expose-headers", o)
        },
      },
    }
  }
  var cb = 5242880,
    pb = Object.freeze(["cache-control", "content-location", "date", "etag", "expires", "vary"])
  function Pa(e, t) {
    let n = e.trim()
    if (n === "*") return !0
    let r = t.startsWith("W/") ? t.slice(2) : t,
      o = 0,
      i = n.length
    while (o < i) {
      let a = n.indexOf(",", o)
      if (a === -1) a = i
      let l = n.slice(o, a).trim()
      if (l.startsWith("W/")) l = l.slice(2)
      if (l === r) return !0
      o = a + 1
    }
    return !1
  }
  function G1(e, t, n) {
    let r = new Headers()
    for (let o = 0; o < n.length; o++) {
      let i = n[o],
        a = e.headers.get(i)
      if (a !== null) r.set(i, a)
    }
    for (let o of e.headers.getSetCookie()) r.append("set-cookie", o)
    return (r.set("etag", t), new Response(null, { status: 304, headers: r }))
  }
  async function fb(e, t) {
    let n = e.headers.get("content-length")
    if (n !== null) {
      let p = Number(n)
      if (Number.isFinite(p) && p > t) return null
    }
    if (e.body === null) return new Uint8Array(0)
    let r = e.clone()
    if (r.body === null) return new Uint8Array(0)
    let o = r.body.getReader(),
      i = [],
      a = 0
    try {
      while (!0) {
        let { done: p, value: f } = await o.read()
        if (p) break
        if (f === void 0) continue
        if (((a += f.byteLength), a > t)) return (await o.cancel().catch(() => {}), null)
        i.push(f)
      }
    } finally {
      o.releaseLock()
    }
    if ((e.body.cancel().catch(() => {}), i.length === 0)) return new Uint8Array(0)
    if (i.length === 1) return i[0]
    let l = new Uint8Array(a),
      c = 0
    for (let p of i) (l.set(p, c), (c += p.byteLength))
    return l
  }
  function z1(e = {}) {
    let t = e.weak ?? !0,
      n = e.minBytes ?? 0,
      r = e.maxBytes ?? cb,
      o = e.retainedHeaders ?? pb,
      i = async (l, c) => {
        let p = c instanceof Response ? c : dt(c)
        if (p.status !== 200 && p.status !== 203) return p
        let f = p.headers.get("cache-control")
        if (f !== null && f.toLowerCase().includes("no-store")) return p
        let h = l.headers.get("if-none-match"),
          y = p.headers.get("etag")
        if (y !== null) {
          if (h !== null && Pa(h, y)) return G1(p, y, o)
          return p
        }
        let g = p.headers.get("content-type")
        if (g !== null && g.toLowerCase().startsWith("text/event-stream")) return p
        let x = await fb(p, r)
        if (x === null) return p
        if (x.byteLength < n)
          return new Response(l.method === "HEAD" ? null : x, {
            status: p.status,
            statusText: p.statusText,
            headers: p.headers,
          })
        let w = fr(x),
          R = t ? `W/"${w}"` : `"${w}"`
        if (h !== null && Pa(h, R)) return G1(p, R, o)
        let T = new Headers(p.headers)
        return (
          T.set("etag", R),
          new Response(l.method === "HEAD" ? null : x, {
            status: p.status,
            statusText: p.statusText,
            headers: T,
          })
        )
      }
    return Fe(({ req: l, next: c }) => {
      let p = l.method
      if (p !== "GET" && p !== "HEAD") return c()
      let f = c()
      if (U(f)) return f.then((h) => i(l, h))
      return i(l, f)
    }, "@bunnyts/etag")
  }
  var db = z1
  var hb = {
    unrepresentable: "any",
    override({ zodSchema: e, jsonSchema: t }) {
      if (t === void 0 || e?._zod?.def?.type !== "date") return
      ;((t.type = "string"), (t.format = "date-time"))
    },
  }
  function yr(e) {
    return e !== null && typeof e === "object" && !Array.isArray(e)
  }
  function mb(e) {
    if (!e || (typeof e !== "object" && typeof e !== "function")) return !1
    let t = e["~standard"]
    if (!yr(t) || t.version !== 1) return !1
    let n = t.jsonSchema
    return yr(n) && typeof n.input === "function"
  }
  function Cn(e) {
    if (!yr(e)) return { type: "object" }
    if (!("$schema" in e)) return e
    let { $schema: t, ...n } = e
    return n
  }
  var an = {
      name: "standard-json-schema",
      canHandle: mb,
      toJsonSchema: (e, t = "input") => {
        let n = e["~standard"].jsonSchema
        for (let r of ["draft-2020-12", "openapi-3.0"])
          try {
            let o = (n[t] ?? n.input)({ target: r, libraryOptions: hb })
            if (yr(o)) return Cn(o)
          } catch {}
        return { type: "object" }
      },
    },
    Oa = { name: "fallback", canHandle: () => !0, toJsonSchema: () => ({ type: "object" }) }
  function Cs(e, t) {
    for (let n of e) if (n.canHandle(t)) return n
    if (an.canHandle(t)) return an
    return Oa
  }
  function X1(e) {
    if (!e || (typeof e !== "object" && typeof e !== "function")) return !1
    let t = e["~standard"]
    return yr(t) && t.version === 1 && typeof t.validate === "function"
  }
  var yb = "https://json-schema.org/draft/2020-12/schema",
    Y1 = /:([A-Za-z0-9_]+)/g
  function Os(e, t = {}) {
    let n = t.converters ?? [],
      r = t.openapiVersion ?? "3.1.0",
      o = t.jsonSchemaDialect ?? (r === "3.2.0" ? yb : void 0),
      i = { schemas: {}, digests: new Map() },
      a = {}
    for (let c of e.routeList) {
      if (c.meta.internal) continue
      let p = gb(c.path),
        f = bb(c, n, i)
      if (!a[p]) a[p] = {}
      a[p][c.method.toLowerCase()] = f
    }
    let l = Object.keys(i.schemas).length > 0
    return {
      openapi: r,
      ...(o !== void 0 && { jsonSchemaDialect: o }),
      info: {
        title: t.title ?? "BunnyTS API",
        version: t.version ?? "0.0.0",
        ...(t.description !== void 0 && { description: t.description }),
      },
      ...(t.servers && { servers: t.servers }),
      paths: a,
      ...(l && { components: { schemas: i.schemas } }),
    }
  }
  function gb(e) {
    return e.replace(Y1, "{$1}")
  }
  function un(e) {
    return e !== null && typeof e === "object" && !Array.isArray(e)
  }
  function Z1(e) {
    let t = e.replace(/[^A-Za-z0-9._-]/g, "_").replace(/^_+|_+$/g, "")
    return t.length > 0 ? t : "Schema"
  }
  function K1(e, t) {
    let n = Z1(t)
    if (!(n in e.schemas)) return n
    let r = 2
    while (`${n}_${r}` in e.schemas) r++
    return `${n}_${r}`
  }
  function $t(e, t) {
    if (Array.isArray(e)) return e.map((r) => $t(r, t))
    if (!un(e)) return e
    let n = {}
    for (let [r, o] of Object.entries(e))
      if (r === "$ref" && typeof o === "string") n[r] = t(o)
      else n[r] = $t(o, t)
    return n
  }
  function Ba(e) {
    if (Array.isArray(e)) return e.some(Ba)
    if (!un(e)) return !1
    if (e.$ref === "#") return !0
    for (let t of Object.values(e)) if (Ba(t)) return !0
    return !1
  }
  function kb(e, t, n) {
    let r = Cn(e),
      o = un(r.$defs) ? r.$defs : un(r.definitions) ? r.definitions : void 0
    if (o) {
      let i = Object.entries(o).filter(([, a]) => un(a))
      if (i.length > 0) {
        let a = new Map(),
          l = []
        for (let [f, h] of i) {
          let y = Cn(h),
            g = $t(y, (w) => {
              for (let R of ["#/$defs/", "#/definitions/"])
                if (w.startsWith(R)) {
                  let T = w.indexOf("/", R.length),
                    I = T < 0 ? w.slice(R.length) : w.slice(R.length, T),
                    H = T < 0 ? "" : w.slice(T)
                  if (I === f) return `#/__SELF__${H}`
                  return `#/components/schemas/${a.get(I) ?? Z1(I)}${H}`
                }
              return w
            }),
            x = t.digests.get(JSON.stringify(g))
          if (x !== void 0) a.set(f, x)
          else {
            let w = K1(t, f)
            ;(a.set(f, w), (t.schemas[w] = {}), l.push({ oldName: f, targetName: w, def: y }))
          }
        }
        let c = (f) => {
          for (let h of ["#/$defs/", "#/definitions/"])
            if (f.startsWith(h)) {
              let y = f.indexOf("/", h.length),
                g = y < 0 ? f.slice(h.length) : f.slice(h.length, y),
                x = y < 0 ? "" : f.slice(y),
                w = a.get(g)
              if (w !== void 0) return `#/components/schemas/${w}${x}`
            }
          return f
        }
        for (let { targetName: f, def: h } of l) {
          let y = $t(h, c)
          t.schemas[f] = y
          let g = `#/components/schemas/${f}`,
            x = $t(y, (w) =>
              w === g || w.startsWith(`${g}/`) ? `#/__SELF__${w.slice(g.length)}` : w,
            )
          t.digests.set(JSON.stringify(x), f)
        }
        let p = {}
        for (let [f, h] of Object.entries(r)) if (f !== "$defs" && f !== "definitions") p[f] = h
        r = $t(p, c)
      }
    }
    if (Ba(r)) {
      let i = $t(r, (p) => (p === "#" ? "#/__SELF__" : p)),
        a = JSON.stringify(i),
        l = t.digests.get(a)
      if (l !== void 0) return { $ref: `#/components/schemas/${l}` }
      let c = K1(t, n)
      return (
        (t.schemas[c] = $t(r, (p) => (p === "#" ? `#/components/schemas/${c}` : p))),
        t.digests.set(a, c),
        { $ref: `#/components/schemas/${c}` }
      )
    }
    return r
  }
  function gr(e, t, n, r, o) {
    let i = Cs(e, t).toJsonSchema(t, o)
    return kb(i, n, r)
  }
  function ep(e, t) {
    let n = e
    if (typeof n.$ref === "string" && n.$ref.startsWith("#/components/schemas/")) {
      let i = n.$ref.slice(21),
        a = t.schemas[i]
      if (a) n = a
    }
    if (!un(n.properties)) return
    let r = {}
    for (let [i, a] of Object.entries(n.properties)) if (un(a)) r[i] = a
    let o = new Set(
      Array.isArray(n.required) ? n.required.filter((i) => typeof i === "string") : [],
    )
    return { properties: r, required: o }
  }
  function Q1(e, t, n, r, o, i) {
    let a = gr(r, n, o, i),
      l = ep(a, o)
    if (!l) return
    for (let [c, p] of Object.entries(l.properties))
      e.push({ name: c, in: t, required: l.required.has(c), schema: p })
  }
  function xb(e) {
    if (e.meta.name) return e.meta.name
    return `${e.method.toLowerCase()}_${e.path.replace(/[^A-Za-z0-9]+/g, "_")}`
  }
  function bb(e, t, n) {
    let r = xb(e),
      o = [],
      i
    if (e.params) {
      let x = gr(t, e.params, n, `${r}_Params`)
      i = ep(x, n)?.properties
    }
    let a = new Set()
    for (let x of e.path.matchAll(Y1)) {
      let w = x[1]
      if (a.has(w)) continue
      a.add(w)
      let R = i?.[w]
      o.push({ name: w, in: "path", required: !0, schema: R ?? { type: "string" } })
    }
    if (e.query) Q1(o, "query", e.query, t, n, `${r}_Query`)
    if (e.headers) Q1(o, "header", e.headers, t, n, `${r}_Headers`)
    let l
    if (e.body) {
      let x = gr(t, e.body, n, `${r}_Body`),
        w = vb(e.meta.examples)
      l = {
        ...(!wb(e.body) && { required: !0 }),
        content: { "application/json": { schema: x, ...(w && { examples: w }) } },
      }
    }
    let c = Rb(e.meta.examples),
      p = {},
      f = Object.entries(e.responses ?? {})
    for (let [x, w] of f)
      p[x] = {
        description: "success",
        content: { "application/json": { schema: gr(t, w, n, `${r}_Response_${x}`, "output") } },
      }
    if (f.length === 0) p["200"] = { description: "success" }
    if (c !== void 0) {
      let x = Object.values(p)[0]
      x.content = { "application/json": { ...x.content?.["application/json"], example: c } }
    }
    if (e.throws)
      for (let [x, w] of Object.entries(e.throws))
        p[x] = {
          description: "declared error",
          content: { "application/json": { schema: gr(t, w, n, `${r}_Error_${x}`) } },
        }
    let h = e.meta,
      y = !!h.deprecated,
      g = typeof h.deprecated === "object" && h.deprecated?.sunset ? h.deprecated.sunset : void 0
    return {
      ...(h.name !== void 0 && { operationId: h.name }),
      ...(h.summary !== void 0 && { summary: h.summary }),
      ...(h.description !== void 0 && { description: h.description }),
      ...(h.tags !== void 0 && { tags: h.tags }),
      ...(y && { deprecated: !0 }),
      ...(o.length > 0 && { parameters: o }),
      ...(l && { requestBody: l }),
      responses: p,
      ...(g && { "x-sunset": g }),
      ...(h.version !== void 0 && { "x-version": h.version }),
    }
  }
  function wb(e) {
    try {
      let t = e["~standard"].validate(void 0)
      if (!(t instanceof Promise)) return !t.issues?.length
      return (t.catch(() => {}), !1)
    } catch {
      return !1
    }
  }
  function vb(e) {
    if (!e) return
    let t = {}
    for (let n of e) if (n.input?.body !== void 0) t[n.name] = { value: n.input.body }
    return Object.keys(t).length > 0 ? t : void 0
  }
  function Rb(e) {
    if (!e) return
    return e.find((n) => n.output?.body !== void 0)?.output?.body
  }
  var tp = "https://cdn.jsdelivr.net/npm/@scalar/api-reference@1.89.0/esm.js"
  function Ns(e = {}) {
    let t = e.specUrl ?? "/openapi.json",
      n = e.title ?? "API Reference",
      r = e.cdnUrl ?? "https://cdn.jsdelivr.net/npm/@scalar/api-reference@1.89.0/esm.js",
      o =
        e.specUrl === void 0 &&
        e.scalar !== void 0 &&
        ("url" in e.scalar || "content" in e.scalar || "sources" in e.scalar),
      i = {
        ...e.scalar,
        ...(!o && { url: t }),
        ...(e.theme !== void 0 && { theme: e.theme }),
        ...(e.layout !== void 0 && { layout: e.layout }),
        ...(e.darkMode !== void 0 && { darkMode: e.darkMode }),
        ...(e.proxyUrl !== void 0 && { proxyUrl: e.proxyUrl }),
      },
      a = e.nonce !== void 0 ? kr(e.nonce) : void 0,
      l =
        a !== void 0
          ? `
  <meta property="csp-nonce" content="${a}" />`
          : "",
      c = a !== void 0 ? ` nonce="${a}"` : ""
    return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${kr(n)}</title>${l}
</head>
<body>
  <div id="app"></div>
  <script type="module"${c}>
    import { createApiReference } from ${Bs(r)}

    createApiReference("#app", ${Bs(i)})
  <\/script>
</body>
</html>`
  }
  function Bs(e) {
    return JSON.stringify(e)
      .replace(/</g, "\\u003c")
      .replace(/>/g, "\\u003e")
      .replace(/&/g, "\\u0026")
      .replace(/\u2028/g, "\\u2028")
      .replace(/\u2029/g, "\\u2029")
  }
  function kr(e) {
    return e.replace(
      /[&<>"']/g,
      (t) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[t],
    )
  }
  function Ds(e = {}) {
    let t = e.specUrl ?? "/openapi.json",
      n = e.title ?? "API Docs",
      r = e.nonce !== void 0 ? ` nonce="${kr(e.nonce)}"` : ""
    return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>${kr(n)}</title>
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5.36.0/swagger-ui.css">
  <style${r}>body { margin: 0 }</style>
</head>
<body>
  <div id="ui"></div>
  <script src="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5.36.0/swagger-ui-bundle.js"><\/script>
  <script${r}>
    window.ui = SwaggerUIBundle({
      url: ${Bs(t)},
      dom_id: "#ui",
      deepLinking: true,
      docExpansion: "list",
    })
  <\/script>
</body>
</html>`
  }
  var Sb = {
      headers: {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "public, max-age=60",
      },
    },
    _b = {
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "public, max-age=60",
      },
    }
  function np(e, t = {}) {
    let n = Os(e, t),
      r = JSON.stringify(n),
      i =
        (t.ui ?? "scalar") === "swagger"
          ? Ds({
              ...(t.specUrl !== void 0 && { specUrl: t.specUrl }),
              ...(t.title !== void 0 && { title: t.title }),
              ...(t.nonce !== void 0 && { nonce: t.nonce }),
            })
          : Ns({
              ...(t.specUrl !== void 0 && { specUrl: t.specUrl }),
              ...(t.title !== void 0 && { title: t.title }),
              ...(t.theme !== void 0 && { theme: t.theme }),
              ...(t.layout !== void 0 && { layout: t.layout }),
              ...(t.darkMode !== void 0 && { darkMode: t.darkMode }),
              ...(t.proxyUrl !== void 0 && { proxyUrl: t.proxyUrl }),
              ...(t.cdnUrl !== void 0 && { cdnUrl: t.cdnUrl }),
              ...(t.nonce !== void 0 && { nonce: t.nonce }),
              ...(t.scalar !== void 0 && { scalar: t.scalar }),
            })
    return { doc: n, spec: () => new Response(r, Sb), docs: () => new Response(i, _b) }
  }
  function Ls(e) {
    if (!e || typeof e !== "object") return !1
    let t = e
    return t.kind === "schema" && typeof t.type === "string"
  }
  var rp = {
      email: "email",
      rfc_email: "email",
      url: "uri",
      uuid: "uuid",
      ipv4: "ipv4",
      ipv6: "ipv6",
      iso_date: "date",
      iso_timestamp: "date-time",
    },
    Tb = {
      trim: !0,
      trim_start: !0,
      trim_end: !0,
      to_lower_case: !0,
      to_upper_case: !0,
      normalize: !0,
      readonly: !0,
      brand: !0,
      flavor: !0,
    },
    sp = { to_number: "number", to_string: "string", to_boolean: "boolean" }
  function Eb(e, t) {
    let n = t.requirement,
      r = e.type === "array",
      o = e.type === "number" || e.type === "integer",
      i = Object.hasOwn(rp, t.type) ? rp[t.type] : void 0
    if (i !== void 0) {
      e.format = i
      return
    }
    switch (t.type) {
      case "integer":
      case "safe_integer":
        e.type = "integer"
        return
      case "non_empty":
        e[r ? "minItems" : "minLength"] = 1
        return
      case "regex":
        if (n instanceof RegExp && /^[uv]?$/.test(n.flags)) e.pattern = n.source
        return
    }
    if (typeof n !== "number") return
    switch (t.type) {
      case "min_length":
        e[r ? "minItems" : "minLength"] = n
        return
      case "max_length":
        e[r ? "maxItems" : "maxLength"] = n
        return
      case "length":
        ;((e[r ? "minItems" : "minLength"] = n), (e[r ? "maxItems" : "maxLength"] = n))
        return
    }
    if (!o) return
    switch (t.type) {
      case "min_value":
        e.minimum = n
        return
      case "max_value":
        e.maximum = n
        return
      case "gt_value":
        e.exclusiveMinimum = n
        return
      case "lt_value":
        e.exclusiveMaximum = n
        return
      case "multiple_of":
        e.multipleOf = n
        return
    }
  }
  function Ib(e, t) {
    if (t.type === "title") e.title = t.title
    else if (t.type === "description") e.description = t.description
    else if (t.type === "examples") e.examples = t.examples
  }
  function Ab(e) {
    let t = e[0]
    if (!Ls(t)) return {}
    let n = { ...qe(t) },
      r = !0
    for (let o = 1; o < e.length; o++) {
      let i = e[o]
      if (i.kind === "metadata") Ib(n, i)
      else if (!r) continue
      else if (i.kind === "validation") Eb(n, i)
      else if (i.kind === "transformation") {
        let a = Object.hasOwn(sp, i.type) ? sp[i.type] : void 0
        if (a !== void 0 && Object.keys(n).length === 0) n.type = a
        else if (!Object.hasOwn(Tb, i.type)) r = !1
      }
    }
    return n
  }
  function Pb(e) {
    return e.type === "optional" || e.type === "exact_optional" || e.type === "nullish"
  }
  function Da(e) {
    if (!e.wrapped) return {}
    let t = qe(e.wrapped),
      n = e.default
    return n === void 0 || typeof n === "function" ? t : { ...t, default: n }
  }
  function Cb(e) {
    let t = e.type
    if (Array.isArray(t)) return { ...e, type: [...t, "null"] }
    if (typeof t === "string") return { ...e, type: [t, "null"] }
    if (Object.keys(e).length === 0) return e
    let { default: n, ...r } = e
    return { anyOf: [r, { type: "null" }], ...(n !== void 0 && { default: n }) }
  }
  function Ob(e) {
    let t = e.entries ?? {},
      n = {},
      r = []
    for (let [o, i] of Object.entries(t)) if (((n[o] = qe(i)), !Pb(i))) r.push(o)
    return {
      type: "object",
      properties: n,
      ...(r.length > 0 && { required: r }),
      ...(e.type === "strict_object" && { additionalProperties: !1 }),
      ...(e.type === "object_with_rest" &&
        e.rest !== void 0 && { additionalProperties: qe(e.rest) }),
    }
  }
  function qe(e) {
    if (e.pipe !== void 0 && e.pipe.length > 0) return Ab(e.pipe)
    switch (e.type) {
      case "string":
        return { type: "string" }
      case "number":
        return { type: "number" }
      case "boolean":
        return { type: "boolean" }
      case "null":
        return { type: "null" }
      case "literal":
        return { const: e.literal }
      case "picklist":
      case "enum":
        return { enum: e.options ?? [] }
      case "array":
        return e.item ? { type: "array", items: qe(e.item) } : { type: "array" }
      case "tuple": {
        let t = e.items ?? []
        return { type: "array", prefixItems: t.map(qe), minItems: t.length }
      }
      case "record":
        return e.value ? { type: "object", additionalProperties: qe(e.value) } : { type: "object" }
      case "object":
      case "loose_object":
      case "strict_object":
      case "object_with_rest":
        return Ob(e)
      case "optional":
      case "exact_optional":
        return Da(e)
      case "nullable":
      case "nullish":
        return Cb(Da(e))
      case "non_optional":
        return e.wrapped ? qe(e.wrapped) : {}
      case "non_nullable":
      case "non_nullish": {
        let t = e.wrapped
        if (!t) return {}
        return t.type === "nullable" || t.type === "nullish" ? Da(t) : qe(t)
      }
      case "union":
      case "variant":
        return { anyOf: (e.options ?? []).filter(Ls).map(qe) }
      case "intersect":
        return { allOf: (e.options ?? []).filter(Ls).map(qe) }
      default:
        return {}
    }
  }
  var Bb = {
    name: "valibot",
    canHandle: Ls,
    toJsonSchema: (e, t) => (an.canHandle(e) ? an.toJsonSchema(e, t) : qe(e)),
  }
  var cn,
    Nb = { lang: void 0, message: void 0, abortEarly: void 0, abortPipeEarly: void 0 }
  function Db(e) {
    cn = { ...cn, ...e }
  }
  function On(e) {
    if (!e && !cn) return Nb
    return {
      lang: e?.lang ?? cn?.lang,
      message: e?.message,
      abortEarly: e?.abortEarly ?? cn?.abortEarly,
      abortPipeEarly: e?.abortPipeEarly ?? cn?.abortPipeEarly,
    }
  }
  function Lb() {
    cn = void 0
  }
  var xr
  function Mb(e, t) {
    if (!xr) xr = new Map()
    xr.set(t, e)
  }
  function ap(e) {
    return xr?.get(e)
  }
  function jb(e) {
    xr?.delete(e)
  }
  var br
  function Fb(e, t) {
    if (!br) br = new Map()
    br.set(t, e)
  }
  function up(e) {
    return br?.get(e)
  }
  function Hb(e) {
    br?.delete(e)
  }
  var ln
  function qb(e, t, n) {
    if (!ln) ln = new Map()
    if (!ln.get(e)) ln.set(e, new Map())
    ln.get(e).set(n, t)
  }
  function lp(e, t) {
    return ln?.get(e)?.get(t)
  }
  function $b(e, t) {
    ln?.get(e)?.delete(t)
  }
  function ue(e) {
    let t = typeof e
    if (t === "string") return `"${e}"`
    if (t === "number" || t === "bigint" || t === "boolean") return `${e}`
    if (t === "object" || t === "function")
      return (e && Object.getPrototypeOf(e)?.constructor?.name) ?? "null"
    return t
  }
  function b(e, t, n, r, o) {
    let i = o && "input" in o ? o.input : n.value,
      a = o?.expected ?? e.expects ?? null,
      l = o?.received ?? ue(i),
      c = {
        kind: e.kind,
        type: e.type,
        input: i,
        expected: a,
        received: l,
        message: `Invalid ${t}: ${a ? `Expected ${a} but r` : "R"}eceived ${l}`,
        requirement: e.requirement,
        path: o?.path,
        issues: o?.issues,
        lang: r.lang,
        abortEarly: r.abortEarly,
        abortPipeEarly: r.abortPipeEarly,
      },
      p = e.kind === "schema",
      f =
        o?.message ??
        e.message ??
        lp(e.reference, c.lang) ??
        (p ? up(c.lang) : null) ??
        r.message ??
        ap(c.lang)
    if (f !== void 0) c.message = typeof f === "function" ? f(c) : f
    if (p) n.typed = !1
    if (n.issues) n.issues.push(c)
    else n.issues = [c]
  }
  function js(e) {
    return {
      typed: e.typed,
      value: e.value,
      issues: e.issues?.map((t) => ({ ...t, path: t.path && [...t.path] })),
    }
  }
  function wr(e, t, n, r) {
    let o = "",
      i = !0,
      a = 0,
      l = 0,
      c = 0,
      p = 0,
      f = (h) => {
        if (h > a) {
          let y = e.slice(a, h).toLowerCase()
          if (i ? n : r) {
            let g = y.charCodeAt(0)
            if (g >= 97 && g <= 122) y = String.fromCharCode(g - 32) + y.slice(1)
            else {
              let x = g >= 55296 && g <= 56319 ? 2 : 1
              y = y.slice(0, x).toUpperCase() + y.slice(x)
            }
          }
          ;((o += i ? y : t + y), (i = !1))
        }
      }
    for (let h = 0; h < e.length; h++) {
      let y = e.charCodeAt(h),
        g,
        x = 1
      if (
        y === 32 ||
        y === 9 ||
        y === 10 ||
        y === 11 ||
        y === 12 ||
        y === 13 ||
        y === 45 ||
        y === 95
      )
        (f(h), (a = h + 1), (g = 0))
      else if (y < 128) g = y >= 65 && y <= 90 ? 1 : y >= 97 && y <= 122 ? 2 : 3
      else {
        let w = String.fromCodePoint(e.codePointAt(h))
        x = w.length
        let R = w.toLowerCase()
        g = R === w.toUpperCase() ? 3 : w === R ? 2 : 1
      }
      if (g === 1 && (l === 2 || l === 3) && h > a) (f(h), (a = h))
      else if (g === 2 && l === 1 && c === 1 && p > a) (f(p), (a = p))
      ;((c = l), (l = g), (p = h), (h += x - 1))
    }
    return (f(e.length), o)
  }
  var Ma
  function vr(e) {
    if (!Ma) Ma = new TextEncoder()
    return Ma.encode(e).length
  }
  function Rr(e) {
    let t = e.length,
      n = e.length - 1
    for (let r = 0; r < n;)
      if (e.codePointAt(r) <= 65535) r++
      else ((r += 2), t--)
    return t
  }
  var ja
  function Sr(e) {
    if (!ja) ja = new Intl.Segmenter()
    let t = ja.segment(e),
      n = 0
    for (let r of t) n++
    return n
  }
  function $s(e, t) {
    if ("pipe" in e) {
      let n = []
      for (let r = e.pipe.length - 1; r >= 0; r--) {
        let o = e.pipe[r]
        if (o.kind === "schema" && "pipe" in o) n.push(o)
        else if (o.kind === "metadata" && o.type === t) return o[t]
      }
      for (let r of n) {
        let o = $s(r, t)
        if (o !== void 0) return o
      }
    }
  }
  var Ms
  function _r(e, t) {
    if (!Ms) Ms = new Map()
    let n = String(e),
      r = Ms.get(n)
    if (!r) ((r = new Intl.Segmenter(e, { granularity: "word" })), Ms.set(n, r))
    let o = r.segment(t),
      i = 0
    for (let a of o) if (a.isWordLike) i++
    return i
  }
  function Ua(e) {
    let t = e.length,
      n = 1,
      r = 0
    while (t) {
      let o = e.charCodeAt(--t)
      if (o >= 48 && o <= 57) {
        let i = o - 48
        ;((n ^= 1), (r += n ? (i > 4 ? i * 2 - 9 : i * 2) : i))
      }
    }
    return r % 10 === 0
  }
  function Fs(e, t) {
    return e === t || (Number.isNaN(e) && Number.isNaN(t))
  }
  function pn(e, t) {
    return (
      Object.prototype.hasOwnProperty.call(e, t) &&
      t !== "__proto__" &&
      t !== "prototype" &&
      t !== "constructor"
    )
  }
  function Tr(e, t) {
    return (Number.isNaN(e) && Number.isNaN(t)) || (e <= t && e >= t)
  }
  function Ce(e, t) {
    let n = [...new Set(e)]
    if (n.length > 1) return `(${n.join(` ${t} `)})`
    return n[0] ?? "never"
  }
  function A(e) {
    return (
      (e["~standard"] = {
        version: 1,
        vendor: "valibot",
        validate: (t) => e["~run"]({ value: t }, On()),
      }),
      e
    )
  }
  function Ub(e, t) {
    let n = {}
    for (let r of e) n[r] = t
    return n
  }
  function Vb(e) {
    let t = {}
    for (let n of e) Object.assign(t, n.entries)
    return t
  }
  function Va(e) {
    if (e.path) {
      let t = "",
        n = ""
      for (let r of e.path)
        if (typeof r.key === "string" || typeof r.key === "number")
          ((t += `${n}${r.key}`), (n = "."))
        else return null
      return t
    }
    return null
  }
  function Wb(e, t) {
    return t.kind === e
  }
  function Jb(e, t) {
    return t.type === e
  }
  var yt = class extends Error {
    constructor(e) {
      ;(super(e[0].message), (this.name = "ValiError"), (this.issues = e))
    }
  }
  function Gb(e) {
    return e instanceof yt
  }
  function cp(e) {
    return {
      kind: "transformation",
      type: "args",
      reference: cp,
      async: !1,
      schema: e,
      "~run"(t, n) {
        let r = t.value
        return (
          (t.value = (...o) => {
            let i = this.schema["~run"]({ value: o }, n)
            if (i.issues) throw new yt(i.issues)
            return r(...i.value)
          }),
          t
        )
      },
    }
  }
  function pp(e) {
    return {
      kind: "transformation",
      type: "args",
      reference: pp,
      async: !1,
      schema: e,
      "~run"(t, n) {
        let r = t.value
        return (
          (t.value = async (...o) => {
            let i = await e["~run"]({ value: o }, n)
            if (i.issues) throw new yt(i.issues)
            return r(...i.value)
          }),
          t
        )
      },
    }
  }
  function fp() {
    return {
      kind: "transformation",
      type: "await",
      reference: fp,
      async: !0,
      async "~run"(e) {
        return ((e.value = await e.value), e)
      },
    }
  }
  var dp =
      /^(?:[\da-zA-Z+/][\da-zA-Z+/][\da-zA-Z+/][\da-zA-Z+/])*(?:[\da-zA-Z+/]{2}==|[\da-zA-Z+/]{3}=)?$/u,
    hp = /^[A-Z]{6}(?!00)[\dA-Z]{2}(?:[\dA-Z]{3})?$/u,
    mp = /^[a-z][\da-z]*$/u,
    yp = /^[+-]?(?:\d*\.)?\d+$/u,
    gp = /^\d+$/u,
    kp =
      /^(?=.{1,253}$)(?:(?![Xx][Nn]--)[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,63}$/u,
    xp = /^[\w+-]+(?:\.[\w+-]+)*@[\da-zA-Z]+(?:[.-][\da-zA-Z]+)*\.[a-zA-Z]{2,}$/u,
    bp =
      /^(?:[\u{1F1E6}-\u{1F1FF}]{2}|\u{1F3F4}[\u{E0061}-\u{E007A}]{2}[\u{E0030}-\u{E0039}\u{E0061}-\u{E007A}]{1,3}\u{E007F}|(?:\p{Emoji}\uFE0F\u20E3?|\p{Emoji_Modifier_Base}\p{Emoji_Modifier}?|(?![\p{Emoji_Modifier_Base}\u{1F1E6}-\u{1F1FF}])\p{Emoji_Presentation})(?:\u200D(?:\p{Emoji}\uFE0F\u20E3?|\p{Emoji_Modifier_Base}\p{Emoji_Modifier}?|(?![\p{Emoji_Modifier_Base}\u{1F1E6}-\u{1F1FF}])\p{Emoji_Presentation}))*)+$/u,
    wp = /^(?:0[hHxX])?[\da-fA-F]+$/u,
    vp = /^#(?:[\da-fA-F]{3,4}|[\da-fA-F]{6}|[\da-fA-F]{8})$/u,
    Rp = /^\d{15}$|^\d{2}-\d{6}-\d{6}-\d$/u,
    Sp = /^(?:(?:[1-9]|1\d|2[0-4])?\d|25[0-5])(?:\.(?:(?:[1-9]|1\d|2[0-4])?\d|25[0-5])){3}$/u,
    _p =
      /^(?:(?:[\da-fA-F]{1,4}:){7}[\da-fA-F]{1,4}|(?:[\da-fA-F]{1,4}:){1,7}:|(?:[\da-fA-F]{1,4}:){1,6}:[\da-fA-F]{1,4}|(?:[\da-fA-F]{1,4}:){1,5}(?::[\da-fA-F]{1,4}){1,2}|(?:[\da-fA-F]{1,4}:){1,4}(?::[\da-fA-F]{1,4}){1,3}|(?:[\da-fA-F]{1,4}:){1,3}(?::[\da-fA-F]{1,4}){1,4}|(?:[\da-fA-F]{1,4}:){1,2}(?::[\da-fA-F]{1,4}){1,5}|[\da-fA-F]{1,4}:(?::[\da-fA-F]{1,4}){1,6}|:(?:(?::[\da-fA-F]{1,4}){1,7}|:)|[fF][eE]80:(?::[\da-fA-F]{0,4}){0,4}%[\da-zA-Z]+|::(?:[fF]{4}(?::0{1,4})?:)?(?:(?:25[0-5]|(?:2[0-4]|1?\d)?\d)\.){3}(?:25[0-5]|(?:2[0-4]|1?\d)?\d)|(?:[\da-fA-F]{1,4}:){1,4}:(?:(?:25[0-5]|(?:2[0-4]|1?\d)?\d)\.){3}(?:25[0-5]|(?:2[0-4]|1?\d)?\d))$/u,
    Tp =
      /^(?:(?:[1-9]|1\d|2[0-4])?\d|25[0-5])(?:\.(?:(?:[1-9]|1\d|2[0-4])?\d|25[0-5])){3}$|^(?:(?:[\da-fA-F]{1,4}:){7}[\da-fA-F]{1,4}|(?:[\da-fA-F]{1,4}:){1,7}:|(?:[\da-fA-F]{1,4}:){1,6}:[\da-fA-F]{1,4}|(?:[\da-fA-F]{1,4}:){1,5}(?::[\da-fA-F]{1,4}){1,2}|(?:[\da-fA-F]{1,4}:){1,4}(?::[\da-fA-F]{1,4}){1,3}|(?:[\da-fA-F]{1,4}:){1,3}(?::[\da-fA-F]{1,4}){1,4}|(?:[\da-fA-F]{1,4}:){1,2}(?::[\da-fA-F]{1,4}){1,5}|[\da-fA-F]{1,4}:(?::[\da-fA-F]{1,4}){1,6}|:(?:(?::[\da-fA-F]{1,4}){1,7}|:)|[fF][eE]80:(?::[\da-fA-F]{0,4}){0,4}%[\da-zA-Z]+|::(?:[fF]{4}(?::0{1,4})?:)?(?:(?:25[0-5]|(?:2[0-4]|1?\d)?\d)\.){3}(?:25[0-5]|(?:2[0-4]|1?\d)?\d)|(?:[\da-fA-F]{1,4}:){1,4}:(?:(?:25[0-5]|(?:2[0-4]|1?\d)?\d)\.){3}(?:25[0-5]|(?:2[0-4]|1?\d)?\d))$/u,
    Ep = /^\d{4}-(?:0[1-9]|1[0-2])-(?:[12]\d|0[1-9]|3[01])$/u,
    Ip = /^\d{4}-(?:0[1-9]|1[0-2])-(?:[12]\d|0[1-9]|3[01])[T ](?:0\d|1\d|2[0-3]):[0-5]\d$/u,
    Ap = /^\d{4}-(?:0[1-9]|1[0-2])-(?:[12]\d|0[1-9]|3[01])[T ](?:0\d|1\d|2[0-3])(?::[0-5]\d){2}$/u,
    Pp = /^(?:0\d|1\d|2[0-3]):[0-5]\d$/u,
    Cp = /^(?:0\d|1\d|2[0-3])(?::[0-5]\d){2}$/u,
    Op =
      /^\d{4}-(?:0[1-9]|1[0-2])-(?:[12]\d|0[1-9]|3[01])[T ](?:0\d|1\d|2[0-3])(?::[0-5]\d){2}(?:\.\d{1,9})?(?:Z| ?[+-](?:0\d|1\d|2[0-3])(?::?[0-5]\d)?)$/u,
    Bp = /^\d{4}-W(?:0[1-9]|[1-4]\d|5[0-3])$/u,
    Np =
      /^(?:[\w-]{2,3}|(?:[\w-][\w-][\w-][\w-])+(?:[\w-]{2,3})?)\.(?:[\w-]{2,3}|(?:[\w-][\w-][\w-][\w-])+(?:[\w-]{2,3})?)?\.(?:[\w-]{2,3}|(?:[\w-][\w-][\w-][\w-])+(?:[\w-]{2,3})?)?$/u,
    Dp = /^(?:[A-Z]{2}[A-Z\d]{3}\d{7}|[A-Z]{2}-[A-Z\d]{3}-\d{2}-\d{5})$/u,
    Lp = /^[a-zA-Z0-9]{27}$/u,
    Mp =
      /^(?:[\da-fA-F]{2}:){5}[\da-fA-F]{2}$|^(?:[\da-fA-F]{2}-){5}[\da-fA-F]{2}$|^(?:[\da-fA-F]{4}\.){2}[\da-fA-F]{4}$/u,
    jp =
      /^(?:[\da-fA-F]{2}:){7}[\da-fA-F]{2}$|^(?:[\da-fA-F]{2}-){7}[\da-fA-F]{2}$|^(?:[\da-fA-F]{4}\.){3}[\da-fA-F]{4}$|^(?:[\da-fA-F]{4}:){3}[\da-fA-F]{4}$/u,
    Fp =
      /^(?:[\da-fA-F]{2}:){5}[\da-fA-F]{2}$|^(?:[\da-fA-F]{2}-){5}[\da-fA-F]{2}$|^(?:[\da-fA-F]{4}\.){2}[\da-fA-F]{4}$|^(?:[\da-fA-F]{2}:){7}[\da-fA-F]{2}$|^(?:[\da-fA-F]{2}-){7}[\da-fA-F]{2}$|^(?:[\da-fA-F]{4}\.){3}[\da-fA-F]{4}$|^(?:[\da-fA-F]{4}:){3}[\da-fA-F]{4}$/u,
    Hp = /^[\w-]+$/u,
    qp = /^(?:0[oO])?[0-7]+$/u,
    $p =
      /^[a-zA-Z0-9.!#$%&'*+\/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/,
    Up = /^[\da-z]+(?:[-_][\da-z]+)*$/u,
    Vp = /^[0-7][\da-hjkmnp-tv-zA-HJKMNP-TV-Z]{25}$/u,
    Wp =
      /^(?:[\da-f]{8}-[\da-f]{4}-[1-8][\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}|0{8}-0{4}-0{4}-0{4}-0{12}|f{8}-f{4}-f{4}-f{4}-f{12})$/iu
  function Jp(e) {
    return {
      kind: "validation",
      type: "base64",
      reference: Jp,
      async: !1,
      expects: null,
      requirement: dp,
      message: e,
      "~run"(t, n) {
        if (t.typed && !this.requirement.test(t.value)) b(this, "Base64", t, n)
        return t
      },
    }
  }
  function Gp(e) {
    return {
      kind: "validation",
      type: "bic",
      reference: Gp,
      async: !1,
      expects: null,
      requirement: hp,
      message: e,
      "~run"(t, n) {
        if (t.typed && !this.requirement.test(t.value)) b(this, "BIC", t, n)
        return t
      },
    }
  }
  function zp(e) {
    return {
      kind: "transformation",
      type: "brand",
      reference: zp,
      async: !1,
      name: e,
      "~run"(t) {
        return t
      },
    }
  }
  function Xp(e, t) {
    return {
      kind: "validation",
      type: "bytes",
      reference: Xp,
      async: !1,
      expects: `${e}`,
      requirement: e,
      message: t,
      "~run"(n, r) {
        if (n.typed) {
          let o = vr(n.value)
          if (o !== this.requirement) b(this, "bytes", n, r, { received: `${o}` })
        }
        return n
      },
    }
  }
  function Kp(e, t) {
    return {
      kind: "validation",
      type: "check",
      reference: Kp,
      async: !1,
      expects: null,
      requirement: e,
      message: t,
      "~run"(n, r) {
        if (n.typed && !this.requirement(n.value)) b(this, "input", n, r)
        return n
      },
    }
  }
  function Qp(e, t) {
    return {
      kind: "validation",
      type: "check",
      reference: Qp,
      async: !0,
      expects: null,
      requirement: e,
      message: t,
      async "~run"(n, r) {
        if (n.typed && !(await this.requirement(n.value))) b(this, "input", n, r)
        return n
      },
    }
  }
  function Yp(e, t) {
    return {
      kind: "validation",
      type: "check_items",
      reference: Yp,
      async: !1,
      expects: null,
      requirement: e,
      message: t,
      "~run"(n, r) {
        if (n.typed)
          for (let o = 0; o < n.value.length; o++) {
            let i = n.value[o]
            if (!this.requirement(i, o, n.value)) {
              if (
                (b(this, "item", n, r, {
                  input: i,
                  path: [{ type: "array", origin: "value", input: n.value, key: o, value: i }],
                }),
                r.abortEarly)
              )
                break
            }
          }
        return n
      },
    }
  }
  function Zp(e, t) {
    return {
      kind: "validation",
      type: "check_items",
      reference: Zp,
      async: !0,
      expects: null,
      requirement: e,
      message: t,
      async "~run"(n, r) {
        if (n.typed) {
          let o = await Promise.all(n.value.map(this.requirement))
          for (let i = 0; i < n.value.length; i++)
            if (!o[i]) {
              let a = n.value[i]
              if (
                (b(this, "item", n, r, {
                  input: a,
                  path: [{ type: "array", origin: "value", input: n.value, key: i, value: a }],
                }),
                r.abortEarly)
              )
                break
            }
        }
        return n
      },
    }
  }
  function ef(e, t) {
    return {
      kind: "validation",
      type: "code_points",
      reference: ef,
      async: !1,
      expects: `${e}`,
      requirement: e,
      message: t,
      "~run"(n, r) {
        if (n.typed) {
          let o = Rr(n.value)
          if (o !== this.requirement) b(this, "code points", n, r, { received: `${o}` })
        }
        return n
      },
    }
  }
  var zb = /^(?:\d{13,19}|\d{4}(?: \d{3,6}){2,4}|\d{4}(?:-\d{3,6}){2,4})$/u,
    Xb = /[- ]/gu,
    Kb = [
      /^3[47]\d{13}$/u,
      /^3(?:0[0-5]|[68]\d)\d{11,13}$/u,
      /^6(?:011|4[4-9]\d|5\d{2})\d{12,15}$/u,
      /^(?:2131|1800|35\d{3})\d{11}$/u,
      /^(?:5[1-5]\d{2}|222\d|22[3-9]\d|2[3-6]\d{2}|27[01]\d|2720)\d{12}$/u,
      /^(?:6[27]\d{14,17}|81\d{14,17})$/u,
      /^4\d{12}(?:\d{3,6})?$/u,
    ]
  function tf(e) {
    return {
      kind: "validation",
      type: "credit_card",
      reference: tf,
      async: !1,
      expects: null,
      requirement(t) {
        let n
        return zb.test(t) && (n = t.replace(Xb, "")) && Kb.some((r) => r.test(n)) && Ua(n)
      },
      message: e,
      "~run"(t, n) {
        if (t.typed && !this.requirement(t.value)) b(this, "credit card", t, n)
        return t
      },
    }
  }
  function nf(e) {
    return {
      kind: "validation",
      type: "cuid2",
      reference: nf,
      async: !1,
      expects: null,
      requirement: mp,
      message: e,
      "~run"(t, n) {
        if (t.typed && !this.requirement.test(t.value)) b(this, "Cuid2", t, n)
        return t
      },
    }
  }
  function rf(e) {
    return {
      kind: "validation",
      type: "decimal",
      reference: rf,
      async: !1,
      expects: null,
      requirement: yp,
      message: e,
      "~run"(t, n) {
        if (t.typed && !this.requirement.test(t.value)) b(this, "decimal", t, n)
        return t
      },
    }
  }
  function sf(e) {
    return { kind: "metadata", type: "description", reference: sf, description: e }
  }
  function of(e) {
    return {
      kind: "validation",
      type: "digits",
      reference: of,
      async: !1,
      expects: null,
      requirement: gp,
      message: e,
      "~run"(t, n) {
        if (t.typed && !this.requirement.test(t.value)) b(this, "digits", t, n)
        return t
      },
    }
  }
  function af(e) {
    return {
      kind: "validation",
      type: "domain",
      reference: af,
      expects: null,
      async: !1,
      requirement: kp,
      message: e,
      "~run"(t, n) {
        if (t.typed && !this.requirement.test(t.value)) b(this, "domain", t, n)
        return t
      },
    }
  }
  function uf(e) {
    return {
      kind: "validation",
      type: "email",
      reference: uf,
      expects: null,
      async: !1,
      requirement: xp,
      message: e,
      "~run"(t, n) {
        if (t.typed && !this.requirement.test(t.value)) b(this, "email", t, n)
        return t
      },
    }
  }
  function lf(e) {
    return {
      kind: "validation",
      type: "emoji",
      reference: lf,
      async: !1,
      expects: null,
      requirement: bp,
      message: e,
      "~run"(t, n) {
        if (t.typed && !this.requirement.test(t.value)) b(this, "emoji", t, n)
        return t
      },
    }
  }
  function cf(e) {
    return {
      kind: "validation",
      type: "empty",
      reference: cf,
      async: !1,
      expects: "0",
      message: e,
      "~run"(t, n) {
        if (t.typed && t.value.length > 0)
          b(this, "length", t, n, { received: `${t.value.length}` })
        return t
      },
    }
  }
  function pf(e, t) {
    return {
      kind: "validation",
      type: "ends_with",
      reference: pf,
      async: !1,
      expects: `"${e}"`,
      requirement: e,
      message: t,
      "~run"(n, r) {
        if (n.typed && !n.value.endsWith(this.requirement))
          b(this, "end", n, r, { received: `"${n.value.slice(-this.requirement.length)}"` })
        return n
      },
    }
  }
  function ff(e, t) {
    return {
      kind: "validation",
      type: "entries",
      reference: ff,
      async: !1,
      expects: `${e}`,
      requirement: e,
      message: t,
      "~run"(n, r) {
        if (!n.typed) return n
        let o = Object.keys(n.value).length
        if (n.typed && o !== this.requirement) b(this, "entries", n, r, { received: `${o}` })
        return n
      },
    }
  }
  function df(e, t) {
    return {
      kind: "validation",
      type: "every_item",
      reference: df,
      async: !1,
      expects: null,
      requirement: e,
      message: t,
      "~run"(n, r) {
        if (n.typed && !n.value.every(this.requirement)) b(this, "item", n, r)
        return n
      },
    }
  }
  function hf(e) {
    return { kind: "metadata", type: "examples", reference: hf, examples: e }
  }
  function mf(e, t) {
    let n = ue(e)
    return {
      kind: "validation",
      type: "excludes",
      reference: mf,
      async: !1,
      expects: `!${n}`,
      requirement: e,
      message: t,
      "~run"(r, o) {
        if (r.typed && r.value.includes(this.requirement)) b(this, "content", r, o, { received: n })
        return r
      },
    }
  }
  function yf(e) {
    return {
      kind: "transformation",
      type: "filter_items",
      reference: yf,
      async: !1,
      operation: e,
      "~run"(t) {
        return ((t.value = t.value.filter(this.operation)), t)
      },
    }
  }
  function gf(e) {
    return {
      kind: "transformation",
      type: "find_item",
      reference: gf,
      async: !1,
      operation: e,
      "~run"(t) {
        return ((t.value = t.value.find(this.operation)), t)
      },
    }
  }
  function kf(e) {
    return {
      kind: "validation",
      type: "finite",
      reference: kf,
      async: !1,
      expects: null,
      requirement: Number.isFinite,
      message: e,
      "~run"(t, n) {
        if (t.typed && !this.requirement(t.value)) b(this, "finite", t, n)
        return t
      },
    }
  }
  function xf(e) {
    return {
      kind: "transformation",
      type: "flavor",
      reference: xf,
      async: !1,
      name: e,
      "~run"(t) {
        return t
      },
    }
  }
  function bf(e, t) {
    return {
      kind: "validation",
      type: "graphemes",
      reference: bf,
      async: !1,
      expects: `${e}`,
      requirement: e,
      message: t,
      "~run"(n, r) {
        if (n.typed) {
          let o = Sr(n.value)
          if (o !== this.requirement) b(this, "graphemes", n, r, { received: `${o}` })
        }
        return n
      },
    }
  }
  function wf(e, t) {
    return {
      kind: "validation",
      type: "gt_value",
      reference: wf,
      async: !1,
      expects: `>${e instanceof Date ? e.toJSON() : ue(e)}`,
      requirement: e,
      message: t,
      "~run"(n, r) {
        if (n.typed && !(n.value > this.requirement))
          b(this, "value", n, r, {
            received: n.value instanceof Date ? n.value.toJSON() : ue(n.value),
          })
        return n
      },
    }
  }
  function vf(e, t) {
    return {
      kind: "transformation",
      type: "guard",
      reference: vf,
      async: !1,
      requirement: e,
      message: t,
      "~run"(n, r) {
        if (n.typed && !this.requirement(n.value)) (b(this, "input", n, r), (n.typed = !1))
        return n
      },
    }
  }
  var Qb = {
    md4: 32,
    md5: 32,
    sha1: 40,
    sha256: 64,
    sha384: 96,
    sha512: 128,
    ripemd128: 32,
    ripemd160: 40,
    tiger128: 32,
    tiger160: 40,
    tiger192: 48,
    crc32: 8,
    crc32b: 8,
    adler32: 8,
  }
  function Rf(e, t) {
    return {
      kind: "validation",
      type: "hash",
      reference: Rf,
      expects: null,
      async: !1,
      requirement: RegExp(e.map((n) => `^[a-fA-F0-9]{${Qb[n]}}$`).join("|"), "u"),
      message: t,
      "~run"(n, r) {
        if (n.typed && !this.requirement.test(n.value)) b(this, "hash", n, r)
        return n
      },
    }
  }
  function Sf(e) {
    return {
      kind: "validation",
      type: "hexadecimal",
      reference: Sf,
      async: !1,
      expects: null,
      requirement: wp,
      message: e,
      "~run"(t, n) {
        if (t.typed && !this.requirement.test(t.value)) b(this, "hexadecimal", t, n)
        return t
      },
    }
  }
  function _f(e) {
    return {
      kind: "validation",
      type: "hex_color",
      reference: _f,
      async: !1,
      expects: null,
      requirement: vp,
      message: e,
      "~run"(t, n) {
        if (t.typed && !this.requirement.test(t.value)) b(this, "hex color", t, n)
        return t
      },
    }
  }
  function Tf(e) {
    return {
      kind: "validation",
      type: "imei",
      reference: Tf,
      async: !1,
      expects: null,
      requirement(t) {
        return Rp.test(t) && Ua(t)
      },
      message: e,
      "~run"(t, n) {
        if (t.typed && !this.requirement(t.value)) b(this, "IMEI", t, n)
        return t
      },
    }
  }
  function Ef(e, t) {
    let n = ue(e)
    return {
      kind: "validation",
      type: "includes",
      reference: Ef,
      async: !1,
      expects: n,
      requirement: e,
      message: t,
      "~run"(r, o) {
        if (r.typed && !r.value.includes(this.requirement))
          b(this, "content", r, o, { received: `!${n}` })
        return r
      },
    }
  }
  function If(e) {
    return {
      kind: "validation",
      type: "integer",
      reference: If,
      async: !1,
      expects: null,
      requirement: Number.isInteger,
      message: e,
      "~run"(t, n) {
        if (t.typed && !this.requirement(t.value)) b(this, "integer", t, n)
        return t
      },
    }
  }
  function Af(e) {
    return {
      kind: "validation",
      type: "ip",
      reference: Af,
      async: !1,
      expects: null,
      requirement: Tp,
      message: e,
      "~run"(t, n) {
        if (t.typed && !this.requirement.test(t.value)) b(this, "IP", t, n)
        return t
      },
    }
  }
  function Pf(e) {
    return {
      kind: "validation",
      type: "ipv4",
      reference: Pf,
      async: !1,
      expects: null,
      requirement: Sp,
      message: e,
      "~run"(t, n) {
        if (t.typed && !this.requirement.test(t.value)) b(this, "IPv4", t, n)
        return t
      },
    }
  }
  function Cf(e) {
    return {
      kind: "validation",
      type: "ipv6",
      reference: Cf,
      async: !1,
      expects: null,
      requirement: _p,
      message: e,
      "~run"(t, n) {
        if (t.typed && !this.requirement.test(t.value)) b(this, "IPv6", t, n)
        return t
      },
    }
  }
  function Yb(e) {
    let t = 0
    for (let n = 0; n < 10; n++) {
      let r = e.charCodeAt(n)
      if (r === 88) t += 10 * (10 - n)
      else if (r >= 48 && r <= 57) t += (r - 48) * (10 - n)
      else return !1
    }
    return t % 11 === 0
  }
  function Zb(e) {
    let t = 0
    for (let n = 0; n < 13; n++) {
      let r = e.charCodeAt(n)
      if (r < 48 || r > 57) return !1
      t += (r - 48) * (n % 2 === 0 ? 1 : 3)
    }
    return t % 10 === 0
  }
  var ew = /[- ]/gu,
    tw = /^\d{9}[\dX]$/u,
    nw = /^97[89]\d{10}$/u
  function Of(e) {
    return {
      kind: "validation",
      type: "isbn",
      reference: Of,
      async: !1,
      expects: null,
      requirement(t) {
        let n = t.replace(ew, "")
        if (tw.test(n)) return Yb(n)
        else if (nw.test(n)) return Zb(n)
        return !1
      },
      message: e,
      "~run"(t, n) {
        if (t.typed && !this.requirement(t.value)) b(this, "ISBN", t, n)
        return t
      },
    }
  }
  function Bf(e) {
    return {
      kind: "validation",
      type: "isrc",
      reference: Bf,
      async: !1,
      expects: null,
      requirement: Dp,
      message: e,
      "~run"(t, n) {
        if (t.typed && !this.requirement.test(t.value)) b(this, "ISRC", t, n)
        return t
      },
    }
  }
  function Nf(e) {
    return {
      kind: "validation",
      type: "iso_date",
      reference: Nf,
      async: !1,
      expects: null,
      requirement: Ep,
      message: e,
      "~run"(t, n) {
        if (t.typed && !this.requirement.test(t.value)) b(this, "date", t, n)
        return t
      },
    }
  }
  function Df(e) {
    return {
      kind: "validation",
      type: "iso_date_time",
      reference: Df,
      async: !1,
      expects: null,
      requirement: Ip,
      message: e,
      "~run"(t, n) {
        if (t.typed && !this.requirement.test(t.value)) b(this, "date-time", t, n)
        return t
      },
    }
  }
  function Lf(e) {
    return {
      kind: "validation",
      type: "iso_date_time_second",
      reference: Lf,
      async: !1,
      expects: null,
      requirement: Ap,
      message: e,
      "~run"(t, n) {
        if (t.typed && !this.requirement.test(t.value)) b(this, "date-time-second", t, n)
        return t
      },
    }
  }
  function Mf(e) {
    return {
      kind: "validation",
      type: "iso_time",
      reference: Mf,
      async: !1,
      expects: null,
      requirement: Pp,
      message: e,
      "~run"(t, n) {
        if (t.typed && !this.requirement.test(t.value)) b(this, "time", t, n)
        return t
      },
    }
  }
  function jf(e) {
    return {
      kind: "validation",
      type: "iso_time_second",
      reference: jf,
      async: !1,
      expects: null,
      requirement: Cp,
      message: e,
      "~run"(t, n) {
        if (t.typed && !this.requirement.test(t.value)) b(this, "time-second", t, n)
        return t
      },
    }
  }
  function Ff(e) {
    return {
      kind: "validation",
      type: "iso_timestamp",
      reference: Ff,
      async: !1,
      expects: null,
      requirement: Op,
      message: e,
      "~run"(t, n) {
        if (t.typed && !this.requirement.test(t.value)) b(this, "timestamp", t, n)
        return t
      },
    }
  }
  function Hf(e) {
    return {
      kind: "validation",
      type: "iso_week",
      reference: Hf,
      async: !1,
      expects: null,
      requirement: Bp,
      message: e,
      "~run"(t, n) {
        if (t.typed && !this.requirement.test(t.value)) b(this, "week", t, n)
        return t
      },
    }
  }
  function qf(e) {
    return {
      kind: "validation",
      type: "jws_compact",
      reference: qf,
      async: !1,
      expects: null,
      requirement: Np,
      message: e,
      "~run"(t, n) {
        if (t.typed && !this.requirement.test(t.value)) b(this, "JWS compact", t, n)
        return t
      },
    }
  }
  function $f(e) {
    return {
      kind: "validation",
      type: "ksuid",
      reference: $f,
      async: !1,
      expects: null,
      requirement: Lp,
      message: e,
      "~run"(t, n) {
        if (t.typed && !this.requirement.test(t.value)) b(this, "KSUID", t, n)
        return t
      },
    }
  }
  function Uf(e, t) {
    return {
      kind: "validation",
      type: "length",
      reference: Uf,
      async: !1,
      expects: `${e}`,
      requirement: e,
      message: t,
      "~run"(n, r) {
        if (n.typed && n.value.length !== this.requirement)
          b(this, "length", n, r, { received: `${n.value.length}` })
        return n
      },
    }
  }
  function Vf(e, t) {
    return {
      kind: "validation",
      type: "lt_value",
      reference: Vf,
      async: !1,
      expects: `<${e instanceof Date ? e.toJSON() : ue(e)}`,
      requirement: e,
      message: t,
      "~run"(n, r) {
        if (n.typed && !(n.value < this.requirement))
          b(this, "value", n, r, {
            received: n.value instanceof Date ? n.value.toJSON() : ue(n.value),
          })
        return n
      },
    }
  }
  function Wf(e) {
    return {
      kind: "validation",
      type: "mac",
      reference: Wf,
      async: !1,
      expects: null,
      requirement: Fp,
      message: e,
      "~run"(t, n) {
        if (t.typed && !this.requirement.test(t.value)) b(this, "MAC", t, n)
        return t
      },
    }
  }
  function Jf(e) {
    return {
      kind: "validation",
      type: "mac48",
      reference: Jf,
      async: !1,
      expects: null,
      requirement: Mp,
      message: e,
      "~run"(t, n) {
        if (t.typed && !this.requirement.test(t.value)) b(this, "48-bit MAC", t, n)
        return t
      },
    }
  }
  function Gf(e) {
    return {
      kind: "validation",
      type: "mac64",
      reference: Gf,
      async: !1,
      expects: null,
      requirement: jp,
      message: e,
      "~run"(t, n) {
        if (t.typed && !this.requirement.test(t.value)) b(this, "64-bit MAC", t, n)
        return t
      },
    }
  }
  function zf(e) {
    return {
      kind: "transformation",
      type: "map_items",
      reference: zf,
      async: !1,
      operation: e,
      "~run"(t) {
        return ((t.value = t.value.map(this.operation)), t)
      },
    }
  }
  function Xf(e, t) {
    return {
      kind: "validation",
      type: "max_bytes",
      reference: Xf,
      async: !1,
      expects: `<=${e}`,
      requirement: e,
      message: t,
      "~run"(n, r) {
        if (n.typed) {
          let o = vr(n.value)
          if (o > this.requirement) b(this, "bytes", n, r, { received: `${o}` })
        }
        return n
      },
    }
  }
  function Kf(e, t) {
    return {
      kind: "validation",
      type: "max_code_points",
      reference: Kf,
      async: !1,
      expects: `<=${e}`,
      requirement: e,
      message: t,
      "~run"(n, r) {
        if (n.typed) {
          let o = Rr(n.value)
          if (o > this.requirement) b(this, "code points", n, r, { received: `${o}` })
        }
        return n
      },
    }
  }
  function Qf(e, t) {
    return {
      kind: "validation",
      type: "max_entries",
      reference: Qf,
      async: !1,
      expects: `<=${e}`,
      requirement: e,
      message: t,
      "~run"(n, r) {
        if (!n.typed) return n
        let o = Object.keys(n.value).length
        if (n.typed && o > this.requirement) b(this, "entries", n, r, { received: `${o}` })
        return n
      },
    }
  }
  function Yf(e, t) {
    return {
      kind: "validation",
      type: "max_graphemes",
      reference: Yf,
      async: !1,
      expects: `<=${e}`,
      requirement: e,
      message: t,
      "~run"(n, r) {
        if (n.typed) {
          let o = Sr(n.value)
          if (o > this.requirement) b(this, "graphemes", n, r, { received: `${o}` })
        }
        return n
      },
    }
  }
  function Zf(e, t) {
    return {
      kind: "validation",
      type: "max_length",
      reference: Zf,
      async: !1,
      expects: `<=${e}`,
      requirement: e,
      message: t,
      "~run"(n, r) {
        if (n.typed && n.value.length > this.requirement)
          b(this, "length", n, r, { received: `${n.value.length}` })
        return n
      },
    }
  }
  function ed(e, t) {
    return {
      kind: "validation",
      type: "max_size",
      reference: ed,
      async: !1,
      expects: `<=${e}`,
      requirement: e,
      message: t,
      "~run"(n, r) {
        if (n.typed && n.value.size > this.requirement)
          b(this, "size", n, r, { received: `${n.value.size}` })
        return n
      },
    }
  }
  function td(e, t) {
    return {
      kind: "validation",
      type: "max_value",
      reference: td,
      async: !1,
      expects: `<=${e instanceof Date ? e.toJSON() : ue(e)}`,
      requirement: e,
      message: t,
      "~run"(n, r) {
        if (n.typed && !(n.value <= this.requirement))
          b(this, "value", n, r, {
            received: n.value instanceof Date ? n.value.toJSON() : ue(n.value),
          })
        return n
      },
    }
  }
  function nd(e, t, n) {
    return {
      kind: "validation",
      type: "max_words",
      reference: nd,
      async: !1,
      expects: `<=${t}`,
      locales: e,
      requirement: t,
      message: n,
      "~run"(r, o) {
        if (r.typed) {
          let i = _r(this.locales, r.value)
          if (i > this.requirement) b(this, "words", r, o, { received: `${i}` })
        }
        return r
      },
    }
  }
  function rd(e) {
    return { kind: "metadata", type: "metadata", reference: rd, metadata: e }
  }
  function sd(e, t) {
    return {
      kind: "validation",
      type: "mime_type",
      reference: sd,
      async: !1,
      expects: Ce(
        e.map((n) => `"${n}"`),
        "|",
      ),
      requirement: e,
      message: t,
      "~run"(n, r) {
        if (n.typed && !this.requirement.includes(n.value.type))
          b(this, "MIME type", n, r, { received: `"${n.value.type}"` })
        return n
      },
    }
  }
  function od(e, t) {
    return {
      kind: "validation",
      type: "min_bytes",
      reference: od,
      async: !1,
      expects: `>=${e}`,
      requirement: e,
      message: t,
      "~run"(n, r) {
        if (n.typed) {
          let o = vr(n.value)
          if (o < this.requirement) b(this, "bytes", n, r, { received: `${o}` })
        }
        return n
      },
    }
  }
  function id(e, t) {
    return {
      kind: "validation",
      type: "min_code_points",
      reference: id,
      async: !1,
      expects: `>=${e}`,
      requirement: e,
      message: t,
      "~run"(n, r) {
        if (n.typed) {
          let o = Rr(n.value)
          if (o < this.requirement) b(this, "code points", n, r, { received: `${o}` })
        }
        return n
      },
    }
  }
  function ad(e, t) {
    return {
      kind: "validation",
      type: "min_entries",
      reference: ad,
      async: !1,
      expects: `>=${e}`,
      requirement: e,
      message: t,
      "~run"(n, r) {
        if (!n.typed) return n
        let o = Object.keys(n.value).length
        if (n.typed && o < this.requirement) b(this, "entries", n, r, { received: `${o}` })
        return n
      },
    }
  }
  function ud(e, t) {
    return {
      kind: "validation",
      type: "min_graphemes",
      reference: ud,
      async: !1,
      expects: `>=${e}`,
      requirement: e,
      message: t,
      "~run"(n, r) {
        if (n.typed) {
          let o = Sr(n.value)
          if (o < this.requirement) b(this, "graphemes", n, r, { received: `${o}` })
        }
        return n
      },
    }
  }
  function ld(e, t) {
    return {
      kind: "validation",
      type: "min_length",
      reference: ld,
      async: !1,
      expects: `>=${e}`,
      requirement: e,
      message: t,
      "~run"(n, r) {
        if (n.typed && n.value.length < this.requirement)
          b(this, "length", n, r, { received: `${n.value.length}` })
        return n
      },
    }
  }
  function cd(e, t) {
    return {
      kind: "validation",
      type: "min_size",
      reference: cd,
      async: !1,
      expects: `>=${e}`,
      requirement: e,
      message: t,
      "~run"(n, r) {
        if (n.typed && n.value.size < this.requirement)
          b(this, "size", n, r, { received: `${n.value.size}` })
        return n
      },
    }
  }
  function pd(e, t) {
    return {
      kind: "validation",
      type: "min_value",
      reference: pd,
      async: !1,
      expects: `>=${e instanceof Date ? e.toJSON() : ue(e)}`,
      requirement: e,
      message: t,
      "~run"(n, r) {
        if (n.typed && !(n.value >= this.requirement))
          b(this, "value", n, r, {
            received: n.value instanceof Date ? n.value.toJSON() : ue(n.value),
          })
        return n
      },
    }
  }
  function fd(e, t, n) {
    return {
      kind: "validation",
      type: "min_words",
      reference: fd,
      async: !1,
      expects: `>=${t}`,
      locales: e,
      requirement: t,
      message: n,
      "~run"(r, o) {
        if (r.typed) {
          let i = _r(this.locales, r.value)
          if (i < this.requirement) b(this, "words", r, o, { received: `${i}` })
        }
        return r
      },
    }
  }
  function dd(e, t) {
    return {
      kind: "validation",
      type: "multiple_of",
      reference: dd,
      async: !1,
      expects: `%${e}`,
      requirement: e,
      message: t,
      "~run"(n, r) {
        if (n.typed && n.value % this.requirement != 0) b(this, "multiple", n, r)
        return n
      },
    }
  }
  function hd(e) {
    return {
      kind: "validation",
      type: "nanoid",
      reference: hd,
      async: !1,
      expects: null,
      requirement: Hp,
      message: e,
      "~run"(t, n) {
        if (t.typed && !this.requirement.test(t.value)) b(this, "Nano ID", t, n)
        return t
      },
    }
  }
  function md(e) {
    return {
      kind: "validation",
      type: "non_empty",
      reference: md,
      async: !1,
      expects: "!0",
      message: e,
      "~run"(t, n) {
        if (t.typed && t.value.length === 0) b(this, "length", t, n, { received: "0" })
        return t
      },
    }
  }
  function yd(e) {
    return {
      kind: "validation",
      type: "non_trimmed",
      reference: yd,
      async: !1,
      expects: null,
      message: e,
      "~run"(t, n) {
        if (t.typed && t.value === t.value.trim()) b(this, "whitespace", t, n)
        return t
      },
    }
  }
  function gd(e) {
    return {
      kind: "transformation",
      type: "normalize",
      reference: gd,
      async: !1,
      form: e,
      "~run"(t) {
        return ((t.value = t.value.normalize(this.form)), t)
      },
    }
  }
  function kd(e, t) {
    return {
      kind: "validation",
      type: "not_bytes",
      reference: kd,
      async: !1,
      expects: `!${e}`,
      requirement: e,
      message: t,
      "~run"(n, r) {
        if (n.typed) {
          let o = vr(n.value)
          if (o === this.requirement) b(this, "bytes", n, r, { received: `${o}` })
        }
        return n
      },
    }
  }
  function xd(e, t) {
    return {
      kind: "validation",
      type: "not_code_points",
      reference: xd,
      async: !1,
      expects: `!${e}`,
      requirement: e,
      message: t,
      "~run"(n, r) {
        if (n.typed) {
          let o = Rr(n.value)
          if (o === this.requirement) b(this, "code points", n, r, { received: `${o}` })
        }
        return n
      },
    }
  }
  function bd(e, t) {
    return {
      kind: "validation",
      type: "not_entries",
      reference: bd,
      async: !1,
      expects: `!${e}`,
      requirement: e,
      message: t,
      "~run"(n, r) {
        if (!n.typed) return n
        let o = Object.keys(n.value).length
        if (n.typed && o === this.requirement) b(this, "entries", n, r, { received: `${o}` })
        return n
      },
    }
  }
  function wd(e, t) {
    return {
      kind: "validation",
      type: "not_graphemes",
      reference: wd,
      async: !1,
      expects: `!${e}`,
      requirement: e,
      message: t,
      "~run"(n, r) {
        if (n.typed) {
          let o = Sr(n.value)
          if (o === this.requirement) b(this, "graphemes", n, r, { received: `${o}` })
        }
        return n
      },
    }
  }
  function vd(e, t) {
    return {
      kind: "validation",
      type: "not_length",
      reference: vd,
      async: !1,
      expects: `!${e}`,
      requirement: e,
      message: t,
      "~run"(n, r) {
        if (n.typed && n.value.length === this.requirement)
          b(this, "length", n, r, { received: `${n.value.length}` })
        return n
      },
    }
  }
  function Rd(e, t) {
    return {
      kind: "validation",
      type: "not_size",
      reference: Rd,
      async: !1,
      expects: `!${e}`,
      requirement: e,
      message: t,
      "~run"(n, r) {
        if (n.typed && n.value.size === this.requirement)
          b(this, "size", n, r, { received: `${n.value.size}` })
        return n
      },
    }
  }
  function Sd(e, t) {
    return {
      kind: "validation",
      type: "not_value",
      reference: Sd,
      async: !1,
      expects: e instanceof Date ? `!${e.toJSON()}` : `!${ue(e)}`,
      requirement: e,
      message: t,
      "~run"(n, r) {
        if (n.typed && Tr(this.requirement, n.value))
          b(this, "value", n, r, {
            received: n.value instanceof Date ? n.value.toJSON() : ue(n.value),
          })
        return n
      },
    }
  }
  function _d(e, t) {
    return {
      kind: "validation",
      type: "not_values",
      reference: _d,
      async: !1,
      expects: `!${Ce(
        e.map((n) => (n instanceof Date ? n.toJSON() : ue(n))),
        "|",
      )}`,
      requirement: e,
      message: t,
      "~run"(n, r) {
        if (n.typed && this.requirement.some((o) => Tr(o, n.value)))
          b(this, "value", n, r, {
            received: n.value instanceof Date ? n.value.toJSON() : ue(n.value),
          })
        return n
      },
    }
  }
  function Td(e, t, n) {
    return {
      kind: "validation",
      type: "not_words",
      reference: Td,
      async: !1,
      expects: `!${t}`,
      locales: e,
      requirement: t,
      message: n,
      "~run"(r, o) {
        if (r.typed) {
          let i = _r(this.locales, r.value)
          if (i === this.requirement) b(this, "words", r, o, { received: `${i}` })
        }
        return r
      },
    }
  }
  function Ed(e) {
    return {
      kind: "validation",
      type: "octal",
      reference: Ed,
      async: !1,
      expects: null,
      requirement: qp,
      message: e,
      "~run"(t, n) {
        if (t.typed && !this.requirement.test(t.value)) b(this, "octal", t, n)
        return t
      },
    }
  }
  var op = [!0, 1, "true", "1", "yes", "y", "on", "enabled"],
    ip = [!1, 0, "false", "0", "no", "n", "off", "disabled"]
  function Id(e, t) {
    let n = (l) => (typeof l === "string" ? l.toLowerCase() : l),
      r = e?.truthy ?? op,
      o = e?.falsy ?? ip,
      i = e?.truthy ? e.truthy.map(n) : op,
      a = e?.falsy ? e.falsy.map(n) : ip
    return {
      kind: "transformation",
      type: "parse_boolean",
      reference: Id,
      expects: Ce([...r, ...o].map(ue), "|"),
      config: e,
      message: t,
      async: !1,
      "~run"(l, c) {
        let p = n(l.value)
        if (i.includes(p)) l.value = !0
        else if (a.includes(p)) l.value = !1
        else (b(this, "boolean", l, c), (l.typed = !1))
        return l
      },
    }
  }
  function Ad(e, t) {
    return {
      kind: "transformation",
      type: "parse_json",
      reference: Ad,
      config: e,
      message: t,
      async: !1,
      "~run"(n, r) {
        try {
          n.value = JSON.parse(n.value, this.config?.reviver)
        } catch (o) {
          if (o instanceof Error)
            (b(this, "JSON", n, r, { received: `"${o.message}"` }), (n.typed = !1))
          else throw o
        }
        return n
      },
    }
  }
  function Pd(e, t) {
    if (e.issues)
      for (let n of t)
        for (let r of e.issues) {
          let o = !1,
            i = Math.min(n.length, r.path?.length ?? 0)
          for (let a = 0; a < i; a++)
            if (n[a] !== r.path[a].key && (n[a] !== "$" || r.path[a].type !== "array")) {
              o = !0
              break
            }
          if (!o) return !1
        }
    return !0
  }
  function Cd(e, t, n) {
    return {
      kind: "validation",
      type: "partial_check",
      reference: Cd,
      async: !1,
      expects: null,
      paths: e,
      requirement: t,
      message: n,
      "~run"(r, o) {
        if ((r.typed || Pd(r, e)) && !this.requirement(r.value)) b(this, "input", r, o)
        return r
      },
    }
  }
  function Od(e, t, n) {
    return {
      kind: "validation",
      type: "partial_check",
      reference: Od,
      async: !0,
      expects: null,
      paths: e,
      requirement: t,
      message: n,
      async "~run"(r, o) {
        if ((r.typed || Pd(r, e)) && !(await this.requirement(r.value))) b(this, "input", r, o)
        return r
      },
    }
  }
  function Bd(e) {
    return {
      kind: "validation",
      type: "raw_check",
      reference: Bd,
      async: !1,
      expects: null,
      "~run"(t, n) {
        return (
          e({ dataset: t, config: n, addIssue: (r) => b(this, r?.label ?? "input", t, n, r) }),
          t
        )
      },
    }
  }
  function Nd(e) {
    return {
      kind: "validation",
      type: "raw_check",
      reference: Nd,
      async: !0,
      expects: null,
      async "~run"(t, n) {
        return (
          await e({
            dataset: t,
            config: n,
            addIssue: (r) => b(this, r?.label ?? "input", t, n, r),
          }),
          t
        )
      },
    }
  }
  function Dd(e) {
    return {
      kind: "transformation",
      type: "raw_transform",
      reference: Dd,
      async: !1,
      "~run"(t, n) {
        let r = e({
          dataset: t,
          config: n,
          addIssue: (o) => b(this, o?.label ?? "input", t, n, o),
          NEVER: null,
        })
        if (t.issues) t.typed = !1
        else t.value = r
        return t
      },
    }
  }
  function Ld(e) {
    return {
      kind: "transformation",
      type: "raw_transform",
      reference: Ld,
      async: !0,
      async "~run"(t, n) {
        let r = await e({
          dataset: t,
          config: n,
          addIssue: (o) => b(this, o?.label ?? "input", t, n, o),
          NEVER: null,
        })
        if (t.issues) t.typed = !1
        else t.value = r
        return t
      },
    }
  }
  function Md() {
    return {
      kind: "transformation",
      type: "readonly",
      reference: Md,
      async: !1,
      "~run"(e) {
        return e
      },
    }
  }
  function jd(e, t) {
    return {
      kind: "transformation",
      type: "reduce_items",
      reference: jd,
      async: !1,
      operation: e,
      initial: t,
      "~run"(n) {
        return ((n.value = n.value.reduce(this.operation, this.initial)), n)
      },
    }
  }
  function Fd(e, t) {
    return {
      kind: "validation",
      type: "regex",
      reference: Fd,
      async: !1,
      expects: `${e}`,
      requirement: e,
      message: t,
      "~run"(n, r) {
        if (n.typed && !this.requirement.test(n.value)) b(this, "format", n, r)
        return n
      },
    }
  }
  function Hd(e) {
    return {
      kind: "transformation",
      type: "returns",
      reference: Hd,
      async: !1,
      schema: e,
      "~run"(t, n) {
        let r = t.value
        return (
          (t.value = (...o) => {
            let i = this.schema["~run"]({ value: r(...o) }, n)
            if (i.issues) throw new yt(i.issues)
            return i.value
          }),
          t
        )
      },
    }
  }
  function qd(e) {
    return {
      kind: "transformation",
      type: "returns",
      reference: qd,
      async: !1,
      schema: e,
      "~run"(t, n) {
        let r = t.value
        return (
          (t.value = async (...o) => {
            let i = await this.schema["~run"]({ value: await r(...o) }, n)
            if (i.issues) throw new yt(i.issues)
            return i.value
          }),
          t
        )
      },
    }
  }
  function $d(e) {
    return {
      kind: "validation",
      type: "rfc_email",
      reference: $d,
      expects: null,
      async: !1,
      requirement: $p,
      message: e,
      "~run"(t, n) {
        if (t.typed && !this.requirement.test(t.value)) b(this, "email", t, n)
        return t
      },
    }
  }
  function Ud(e) {
    return {
      kind: "validation",
      type: "safe_integer",
      reference: Ud,
      async: !1,
      expects: null,
      requirement: Number.isSafeInteger,
      message: e,
      "~run"(t, n) {
        if (t.typed && !this.requirement(t.value)) b(this, "safe integer", t, n)
        return t
      },
    }
  }
  function Vd(e, t) {
    return {
      kind: "validation",
      type: "size",
      reference: Vd,
      async: !1,
      expects: `${e}`,
      requirement: e,
      message: t,
      "~run"(n, r) {
        if (n.typed && n.value.size !== this.requirement)
          b(this, "size", n, r, { received: `${n.value.size}` })
        return n
      },
    }
  }
  function Wd(e) {
    return {
      kind: "validation",
      type: "slug",
      reference: Wd,
      async: !1,
      expects: null,
      requirement: Up,
      message: e,
      "~run"(t, n) {
        if (t.typed && !this.requirement.test(t.value)) b(this, "slug", t, n)
        return t
      },
    }
  }
  function Jd(e, t) {
    return {
      kind: "validation",
      type: "some_item",
      reference: Jd,
      async: !1,
      expects: null,
      requirement: e,
      message: t,
      "~run"(n, r) {
        if (n.typed && !n.value.some(this.requirement)) b(this, "item", n, r)
        return n
      },
    }
  }
  function Gd(e) {
    return {
      kind: "transformation",
      type: "sort_items",
      reference: Gd,
      async: !1,
      operation: e,
      "~run"(t) {
        return ((t.value = t.value.sort(this.operation)), t)
      },
    }
  }
  function zd(e, t) {
    return {
      kind: "validation",
      type: "starts_with",
      reference: zd,
      async: !1,
      expects: `"${e}"`,
      requirement: e,
      message: t,
      "~run"(n, r) {
        if (n.typed && !n.value.startsWith(this.requirement))
          b(this, "start", n, r, { received: `"${n.value.slice(0, this.requirement.length)}"` })
        return n
      },
    }
  }
  function Xd(e, t) {
    return {
      kind: "transformation",
      type: "stringify_json",
      reference: Xd,
      message: t,
      config: e,
      async: !1,
      "~run"(n, r) {
        try {
          let o = JSON.stringify(n.value, this.config?.replacer, this.config?.space)
          if (o === void 0) (b(this, "JSON", n, r), (n.typed = !1))
          else n.value = o
        } catch (o) {
          if (o instanceof Error)
            (b(this, "JSON", n, r, { received: `"${o.message}"` }), (n.typed = !1))
          else throw o
        }
        return n
      },
    }
  }
  function Kd(e) {
    return { kind: "metadata", type: "title", reference: Kd, title: e }
  }
  function Qd(e) {
    return {
      kind: "transformation",
      type: "to_bigint",
      reference: Qd,
      async: !1,
      message: e,
      "~run"(t, n) {
        try {
          t.value = BigInt(t.value)
        } catch {
          ;(b(this, "bigint", t, n), (t.typed = !1))
        }
        return t
      },
    }
  }
  function Yd() {
    return {
      kind: "transformation",
      type: "to_boolean",
      reference: Yd,
      async: !1,
      "~run"(e) {
        return ((e.value = Boolean(e.value)), e)
      },
    }
  }
  function Zd() {
    return {
      kind: "transformation",
      type: "to_camel_case",
      reference: Zd,
      async: !1,
      "~run"(e) {
        return ((e.value = wr(e.value, "", !1, !0)), e)
      },
    }
  }
  function eh(e) {
    return {
      kind: "transformation",
      type: "to_date",
      reference: eh,
      async: !1,
      message: e,
      "~run"(t, n) {
        try {
          if (((t.value = new Date(t.value)), isNaN(t.value)))
            (b(this, "date", t, n, { received: '"Invalid Date"' }), (t.typed = !1))
        } catch {
          ;(b(this, "date", t, n), (t.typed = !1))
        }
        return t
      },
    }
  }
  function th() {
    return {
      kind: "transformation",
      type: "to_kebab_case",
      reference: th,
      async: !1,
      "~run"(e) {
        return ((e.value = wr(e.value, "-", !1, !1)), e)
      },
    }
  }
  function nh() {
    return {
      kind: "transformation",
      type: "to_lower_case",
      reference: nh,
      async: !1,
      "~run"(e) {
        return ((e.value = e.value.toLowerCase()), e)
      },
    }
  }
  function rh(e) {
    return {
      kind: "transformation",
      type: "to_max_value",
      reference: rh,
      async: !1,
      requirement: e,
      "~run"(t) {
        return ((t.value = t.value > this.requirement ? this.requirement : t.value), t)
      },
    }
  }
  function sh(e) {
    return {
      kind: "transformation",
      type: "to_min_value",
      reference: sh,
      async: !1,
      requirement: e,
      "~run"(t) {
        return ((t.value = t.value < this.requirement ? this.requirement : t.value), t)
      },
    }
  }
  function oh(e) {
    return {
      kind: "transformation",
      type: "to_number",
      reference: oh,
      async: !1,
      message: e,
      "~run"(t, n) {
        try {
          if (((t.value = Number(t.value)), isNaN(t.value)))
            (b(this, "number", t, n), (t.typed = !1))
        } catch {
          ;(b(this, "number", t, n), (t.typed = !1))
        }
        return t
      },
    }
  }
  function ih() {
    return {
      kind: "transformation",
      type: "to_pascal_case",
      reference: ih,
      async: !1,
      "~run"(e) {
        return ((e.value = wr(e.value, "", !0, !0)), e)
      },
    }
  }
  function ah() {
    return {
      kind: "transformation",
      type: "to_snake_case",
      reference: ah,
      async: !1,
      "~run"(e) {
        return ((e.value = wr(e.value, "_", !1, !1)), e)
      },
    }
  }
  function uh(e) {
    return {
      kind: "transformation",
      type: "to_string",
      reference: uh,
      async: !1,
      message: e,
      "~run"(t, n) {
        try {
          t.value = String(t.value)
        } catch {
          ;(b(this, "string", t, n), (t.typed = !1))
        }
        return t
      },
    }
  }
  function lh() {
    return {
      kind: "transformation",
      type: "to_upper_case",
      reference: lh,
      async: !1,
      "~run"(e) {
        return ((e.value = e.value.toUpperCase()), e)
      },
    }
  }
  function ch(e) {
    return {
      kind: "transformation",
      type: "transform",
      reference: ch,
      async: !1,
      operation: e,
      "~run"(t) {
        return ((t.value = this.operation(t.value)), t)
      },
    }
  }
  function ph(e) {
    return {
      kind: "transformation",
      type: "transform",
      reference: ph,
      async: !0,
      operation: e,
      async "~run"(t) {
        return ((t.value = await this.operation(t.value)), t)
      },
    }
  }
  function fh() {
    return {
      kind: "transformation",
      type: "trim",
      reference: fh,
      async: !1,
      "~run"(e) {
        return ((e.value = e.value.trim()), e)
      },
    }
  }
  function dh() {
    return {
      kind: "transformation",
      type: "trim_end",
      reference: dh,
      async: !1,
      "~run"(e) {
        return ((e.value = e.value.trimEnd()), e)
      },
    }
  }
  function hh(e) {
    return {
      kind: "validation",
      type: "trimmed",
      reference: hh,
      async: !1,
      expects: null,
      message: e,
      "~run"(t, n) {
        if (t.typed && t.value !== t.value.trim()) b(this, "whitespace", t, n)
        return t
      },
    }
  }
  function mh() {
    return {
      kind: "transformation",
      type: "trim_start",
      reference: mh,
      async: !1,
      "~run"(e) {
        return ((e.value = e.value.trimStart()), e)
      },
    }
  }
  function yh(e) {
    return {
      kind: "validation",
      type: "ulid",
      reference: yh,
      async: !1,
      expects: null,
      requirement: Vp,
      message: e,
      "~run"(t, n) {
        if (t.typed && !this.requirement.test(t.value)) b(this, "ULID", t, n)
        return t
      },
    }
  }
  function gh(e) {
    return {
      kind: "validation",
      type: "url",
      reference: gh,
      async: !1,
      expects: null,
      requirement(t) {
        try {
          if (URL.canParse) return URL.canParse(t)
          return (new URL(t), !0)
        } catch {
          return !1
        }
      },
      message: e,
      "~run"(t, n) {
        if (t.typed && !this.requirement(t.value)) b(this, "URL", t, n)
        return t
      },
    }
  }
  function kh(e) {
    return {
      kind: "validation",
      type: "uuid",
      reference: kh,
      async: !1,
      expects: null,
      requirement: Wp,
      message: e,
      "~run"(t, n) {
        if (t.typed && !this.requirement.test(t.value)) b(this, "UUID", t, n)
        return t
      },
    }
  }
  function xh(e, t) {
    return {
      kind: "validation",
      type: "value",
      reference: xh,
      async: !1,
      expects: e instanceof Date ? e.toJSON() : ue(e),
      requirement: e,
      message: t,
      "~run"(n, r) {
        if (n.typed && !Tr(this.requirement, n.value))
          b(this, "value", n, r, {
            received: n.value instanceof Date ? n.value.toJSON() : ue(n.value),
          })
        return n
      },
    }
  }
  function bh(e, t) {
    return {
      kind: "validation",
      type: "values",
      reference: bh,
      async: !1,
      expects: `${Ce(
        e.map((n) => (n instanceof Date ? n.toJSON() : ue(n))),
        "|",
      )}`,
      requirement: e,
      message: t,
      "~run"(n, r) {
        if (n.typed && !this.requirement.some((o) => Tr(o, n.value)))
          b(this, "value", n, r, {
            received: n.value instanceof Date ? n.value.toJSON() : ue(n.value),
          })
        return n
      },
    }
  }
  function wh(e, t, n) {
    return {
      kind: "validation",
      type: "words",
      reference: wh,
      async: !1,
      expects: `${t}`,
      locales: e,
      requirement: t,
      message: n,
      "~run"(r, o) {
        if (r.typed) {
          let i = _r(this.locales, r.value)
          if (i !== this.requirement) b(this, "words", r, o, { received: `${i}` })
        }
        return r
      },
    }
  }
  var Us = { abortEarly: !0 }
  function rw(e, t) {
    let n = e["~run"]({ value: t }, Us).issues
    if (n) throw new yt(n)
  }
  var vh = class {
    constructor(e) {
      ;((this.refCount = 0),
        (this.maxSize = e?.maxSize ?? 1e3),
        (this.maxAge = e?.maxAge ?? 1 / 0),
        (this.hasMaxAge = isFinite(this.maxAge)))
    }
    stringify(e) {
      let t = typeof e
      if (t === "string") return JSON.stringify(e)
      if (t === "number" || t === "boolean") return `${e}`
      if (t === "bigint") return `${e}n`
      if (t === "object" || t === "function") {
        if (e) {
          this.refIds ?? (this.refIds = new WeakMap())
          let n = this.refIds.get(e)
          if (!n) ((n = ++this.refCount), this.refIds.set(e, n))
          return `#${n}`
        }
        return "null"
      }
      return t
    }
    key(e, t = {}) {
      return `${this.stringify(e)}|${this.stringify(t.lang)}|${this.stringify(t.message)}|${this.stringify(t.abortEarly)}|${this.stringify(t.abortPipeEarly)}`
    }
    get(e) {
      if (!this.store) return
      let t = this.store.get(e)
      if (!t) return
      if (this.hasMaxAge && Date.now() - t[1] > this.maxAge) {
        this.store.delete(e)
        return
      }
      return (this.store.delete(e), this.store.set(e, t), t[0])
    }
    set(e, t) {
      ;(this.store ?? (this.store = new Map()), this.store.delete(e))
      let n = this.hasMaxAge ? Date.now() : 0
      if ((this.store.set(e, [t, n]), this.store.size > this.maxSize))
        this.store.delete(this.store.keys().next().value)
    }
    clear() {
      this.store?.clear()
    }
  }
  function sw(e, t) {
    return A({
      ...e,
      cacheConfig: t,
      cache: new vh(t),
      "~run"(n, r) {
        let o = this.cache.key(n.value, r),
          i = this.cache.get(o)
        if (!i) this.cache.set(o, (i = e["~run"](n, r)))
        return js(i)
      },
    })
  }
  function ow(e, t) {
    let n
    return A({
      ...e,
      async: !0,
      cacheConfig: t,
      cache: new vh(t),
      async "~run"(r, o) {
        let i = this.cache.key(r.value, o),
          a = this.cache.get(i)
        if (a) return js(a)
        let l = n?.get(i)
        if (!l) (n ?? (n = new Map()), (l = Promise.resolve(e["~run"](r, o))), n.set(i, l))
        try {
          let c = await l
          return (this.cache.set(i, c), js(c))
        } finally {
          n?.delete(i)
        }
      },
    })
  }
  function iw(e, t) {
    return A({
      ...e,
      "~run"(n, r) {
        return e["~run"](n, { ...r, ...t })
      },
    })
  }
  function Oe(e, t, n) {
    return typeof e.fallback === "function" ? e.fallback(t, n) : e.fallback
  }
  function aw(e, t) {
    return A({
      ...e,
      fallback: t,
      "~run"(n, r) {
        let o = e["~run"](n, r)
        return o.issues ? { typed: !0, value: Oe(this, o, r) } : o
      },
    })
  }
  function uw(e, t) {
    return A({
      ...e,
      fallback: t,
      async: !0,
      async "~run"(n, r) {
        let o = await e["~run"](n, r)
        return o.issues ? { typed: !0, value: await Oe(this, o, r) } : o
      },
    })
  }
  function lw(e) {
    let t = {}
    for (let n of e)
      if (n.path) {
        let r = Va(n)
        if (r !== null) {
          if (!t.nested) t.nested = {}
          if (Object.prototype.hasOwnProperty.call(t.nested, r)) t.nested[r].push(n.message)
          else t.nested[r] = [n.message]
        } else if (t.other) t.other.push(n.message)
        else t.other = [n.message]
      } else if (t.root) t.root.push(n.message)
      else t.root = [n.message]
    return t
  }
  function cw(e, t) {
    return {
      ...e,
      "~run"(n, r) {
        let o = n.issues && [...n.issues]
        if (((n = e["~run"](n, r)), n.issues)) {
          for (let i of n.issues)
            if (!o?.includes(i)) {
              let a = n.value
              for (let l of t) {
                let c = a[l],
                  p = { type: "unknown", origin: "value", input: a, key: l, value: c }
                if (i.path) i.path.push(p)
                else i.path = [p]
                if (!c) break
                a = c
              }
            }
        }
        return n
      },
    }
  }
  function pw(e, t) {
    return {
      ...e,
      async: !0,
      async "~run"(n, r) {
        let o = n.issues && [...n.issues]
        if (((n = await e["~run"](n, r)), n.issues)) {
          for (let i of n.issues)
            if (!o?.includes(i)) {
              let a = n.value
              for (let l of t) {
                let c = a[l],
                  p = { type: "unknown", origin: "value", input: a, key: l, value: c }
                if (i.path) i.path.push(p)
                else i.path = [p]
                if (!c) break
                a = c
              }
            }
        }
        return n
      },
    }
  }
  function me(e, t, n) {
    return typeof e.default === "function" ? e.default(t, n) : e.default
  }
  function Fa(e) {
    if ("entries" in e) {
      let t = {}
      for (let n in e.entries) t[n] = Fa(e.entries[n])
      return t
    }
    if ("items" in e) return e.items.map(Fa)
    return me(e)
  }
  async function Ha(e) {
    if ("entries" in e)
      return Object.fromEntries(
        await Promise.all(Object.entries(e.entries).map(async ([t, n]) => [t, await Ha(n)])),
      )
    if ("items" in e) return Promise.all(e.items.map(Ha))
    return me(e)
  }
  function fw(e) {
    return $s(e, "description")
  }
  function dw(e) {
    let t = []
    function n(r) {
      if ("pipe" in r) {
        for (let o of r.pipe)
          if (o.kind === "schema" && "pipe" in o) n(o)
          else if (o.kind === "metadata" && o.type === "examples")
            for (let i of o.examples) t.push(i)
      }
    }
    return (n(e), t)
  }
  function qa(e) {
    if ("entries" in e) {
      let t = {}
      for (let n in e.entries) t[n] = qa(e.entries[n])
      return t
    }
    if ("items" in e) return e.items.map(qa)
    return Oe(e)
  }
  async function $a(e) {
    if ("entries" in e)
      return Object.fromEntries(
        await Promise.all(Object.entries(e.entries).map(async ([t, n]) => [t, await $a(n)])),
      )
    if ("items" in e) return Promise.all(e.items.map($a))
    return Oe(e)
  }
  function hw(e) {
    let t = {}
    function n(r) {
      if ("pipe" in r) {
        for (let o of r.pipe)
          if (o.kind === "schema" && "pipe" in o) n(o)
          else if (o.kind === "metadata" && o.type === "metadata") Object.assign(t, o.metadata)
      }
    }
    return (n(e), t)
  }
  function mw(e) {
    return $s(e, "title")
  }
  function yw(e, t) {
    return !e["~run"]({ value: t }, Us).issues
  }
  function Rh() {
    return A({
      kind: "schema",
      type: "any",
      reference: Rh,
      expects: "any",
      async: !1,
      "~run"(e) {
        return ((e.typed = !0), e)
      },
    })
  }
  function Sh(e, t) {
    return A({
      kind: "schema",
      type: "array",
      reference: Sh,
      expects: "Array",
      async: !1,
      item: e,
      message: t,
      "~run"(n, r) {
        let o = n.value
        if (Array.isArray(o)) {
          ;((n.typed = !0), (n.value = []))
          for (let i = 0; i < o.length; i++) {
            let a = o[i],
              l = this.item["~run"]({ value: a }, r)
            if (l.issues) {
              let c = { type: "array", origin: "value", input: o, key: i, value: a }
              for (let p of l.issues) {
                if (p.path) p.path.unshift(c)
                else p.path = [c]
                n.issues?.push(p)
              }
              if (!n.issues) n.issues = l.issues
              if (r.abortEarly) {
                n.typed = !1
                break
              }
            }
            if (!l.typed) n.typed = !1
            n.value.push(l.value)
          }
        } else b(this, "type", n, r)
        return n
      },
    })
  }
  function _h(e, t) {
    return A({
      kind: "schema",
      type: "array",
      reference: _h,
      expects: "Array",
      async: !0,
      item: e,
      message: t,
      async "~run"(n, r) {
        let o = n.value
        if (Array.isArray(o)) {
          ;((n.typed = !0), (n.value = []))
          let i = await Promise.all(o.map((a) => this.item["~run"]({ value: a }, r)))
          for (let a = 0; a < i.length; a++) {
            let l = i[a]
            if (l.issues) {
              let c = { type: "array", origin: "value", input: o, key: a, value: o[a] }
              for (let p of l.issues) {
                if (p.path) p.path.unshift(c)
                else p.path = [c]
                n.issues?.push(p)
              }
              if (!n.issues) n.issues = l.issues
              if (r.abortEarly) {
                n.typed = !1
                break
              }
            }
            if (!l.typed) n.typed = !1
            n.value.push(l.value)
          }
        } else b(this, "type", n, r)
        return n
      },
    })
  }
  function Th(e) {
    return A({
      kind: "schema",
      type: "bigint",
      reference: Th,
      expects: "bigint",
      async: !1,
      message: e,
      "~run"(t, n) {
        if (typeof t.value === "bigint") t.typed = !0
        else b(this, "type", t, n)
        return t
      },
    })
  }
  function Eh(e) {
    return A({
      kind: "schema",
      type: "blob",
      reference: Eh,
      expects: "Blob",
      async: !1,
      message: e,
      "~run"(t, n) {
        if (t.value instanceof Blob) t.typed = !0
        else b(this, "type", t, n)
        return t
      },
    })
  }
  function Ih(e) {
    return A({
      kind: "schema",
      type: "boolean",
      reference: Ih,
      expects: "boolean",
      async: !1,
      message: e,
      "~run"(t, n) {
        if (typeof t.value === "boolean") t.typed = !0
        else b(this, "type", t, n)
        return t
      },
    })
  }
  function Ah(e, t) {
    return A({
      kind: "schema",
      type: "custom",
      reference: Ah,
      expects: "unknown",
      async: !1,
      check: e,
      message: t,
      "~run"(n, r) {
        if (this.check(n.value)) n.typed = !0
        else b(this, "type", n, r)
        return n
      },
    })
  }
  function Ph(e, t) {
    return A({
      kind: "schema",
      type: "custom",
      reference: Ph,
      expects: "unknown",
      async: !0,
      check: e,
      message: t,
      async "~run"(n, r) {
        if (await this.check(n.value)) n.typed = !0
        else b(this, "type", n, r)
        return n
      },
    })
  }
  function Ch(e) {
    return A({
      kind: "schema",
      type: "date",
      reference: Ch,
      expects: "Date",
      async: !1,
      message: e,
      "~run"(t, n) {
        if (t.value instanceof Date)
          if (!isNaN(t.value)) t.typed = !0
          else b(this, "type", t, n, { received: '"Invalid Date"' })
        else b(this, "type", t, n)
        return t
      },
    })
  }
  function Oh(e, t) {
    let n = []
    for (let r in e)
      if (`${+r}` !== r || typeof e[r] !== "string" || !Object.is(e[e[r]], +r)) n.push(e[r])
    return A({
      kind: "schema",
      type: "enum",
      reference: Oh,
      expects: Ce(n.map(ue), "|"),
      async: !1,
      enum: e,
      options: n,
      message: t,
      "~run"(r, o) {
        if (this.options.includes(r.value)) r.typed = !0
        else b(this, "type", r, o)
        return r
      },
    })
  }
  function Bh(e, t) {
    return A({
      kind: "schema",
      type: "exact_optional",
      reference: Bh,
      expects: e.expects,
      async: !1,
      wrapped: e,
      default: t,
      "~run"(n, r) {
        return this.wrapped["~run"](n, r)
      },
    })
  }
  function Nh(e, t) {
    return A({
      kind: "schema",
      type: "exact_optional",
      reference: Nh,
      expects: e.expects,
      async: !0,
      wrapped: e,
      default: t,
      async "~run"(n, r) {
        return this.wrapped["~run"](n, r)
      },
    })
  }
  function Dh(e) {
    return A({
      kind: "schema",
      type: "file",
      reference: Dh,
      expects: "File",
      async: !1,
      message: e,
      "~run"(t, n) {
        if (t.value instanceof File) t.typed = !0
        else b(this, "type", t, n)
        return t
      },
    })
  }
  function Lh(e) {
    return A({
      kind: "schema",
      type: "function",
      reference: Lh,
      expects: "Function",
      async: !1,
      message: e,
      "~run"(t, n) {
        if (typeof t.value === "function") t.typed = !0
        else b(this, "type", t, n)
        return t
      },
    })
  }
  function Mh(e, t) {
    return A({
      kind: "schema",
      type: "instance",
      reference: Mh,
      expects: e.name,
      async: !1,
      class: e,
      message: t,
      "~run"(n, r) {
        if (n.value instanceof this.class) n.typed = !0
        else b(this, "type", n, r)
        return n
      },
    })
  }
  function Hs(e, t) {
    if (typeof e === typeof t) {
      if (Fs(e, t) || (e instanceof Date && t instanceof Date && Fs(+e, +t))) return { value: e }
      if (e && t && e.constructor === Object && t.constructor === Object) {
        let n = { ...e, ...t }
        for (let r in t)
          if (
            Object.prototype.hasOwnProperty.call(e, r) &&
            Object.prototype.hasOwnProperty.call(t, r)
          ) {
            let o = Hs(e[r], t[r])
            if (o.issue) return o
            n[r] = o.value
          }
        return { value: n }
      }
      if (Array.isArray(e) && Array.isArray(t)) {
        if (e.length === t.length) {
          let n = [...e]
          for (let r = 0; r < e.length; r++) {
            let o = Hs(e[r], t[r])
            if (o.issue) return o
            n[r] = o.value
          }
          return { value: n }
        }
      }
    }
    return { issue: !0 }
  }
  function jh(e, t) {
    return A({
      kind: "schema",
      type: "intersect",
      reference: jh,
      expects: Ce(
        e.map((n) => n.expects),
        "&",
      ),
      async: !1,
      options: e,
      message: t,
      "~run"(n, r) {
        if (this.options.length) {
          let o = n.value,
            i
          n.typed = !0
          for (let a of this.options) {
            let l = a["~run"]({ value: o }, r)
            if (l.issues) {
              if (n.issues) for (let c of l.issues) n.issues.push(c)
              else n.issues = l.issues
              if (r.abortEarly) {
                n.typed = !1
                break
              }
            }
            if (!l.typed) n.typed = !1
            if (n.typed)
              if (i) i.push(l.value)
              else i = [l.value]
          }
          if (n.typed) {
            n.value = i[0]
            for (let a = 1; a < i.length; a++) {
              let l = Hs(n.value, i[a])
              if (l.issue) {
                b(this, "type", n, r, { received: "unknown" })
                break
              }
              n.value = l.value
            }
          }
        } else b(this, "type", n, r)
        return n
      },
    })
  }
  function Fh(e, t) {
    return A({
      kind: "schema",
      type: "intersect",
      reference: Fh,
      expects: Ce(
        e.map((n) => n.expects),
        "&",
      ),
      async: !0,
      options: e,
      message: t,
      async "~run"(n, r) {
        if (this.options.length) {
          let o = n.value,
            i
          n.typed = !0
          let a = await Promise.all(this.options.map((l) => l["~run"]({ value: o }, r)))
          for (let l of a) {
            if (l.issues) {
              if (n.issues) for (let c of l.issues) n.issues.push(c)
              else n.issues = l.issues
              if (r.abortEarly) {
                n.typed = !1
                break
              }
            }
            if (!l.typed) n.typed = !1
            if (n.typed)
              if (i) i.push(l.value)
              else i = [l.value]
          }
          if (n.typed) {
            n.value = i[0]
            for (let l = 1; l < i.length; l++) {
              let c = Hs(n.value, i[l])
              if (c.issue) {
                b(this, "type", n, r, { received: "unknown" })
                break
              }
              n.value = c.value
            }
          }
        } else b(this, "type", n, r)
        return n
      },
    })
  }
  function Hh(e) {
    return A({
      kind: "schema",
      type: "lazy",
      reference: Hh,
      expects: "unknown",
      async: !1,
      getter: e,
      "~run"(t, n) {
        return this.getter(t.value)["~run"](t, n)
      },
    })
  }
  function qh(e) {
    return A({
      kind: "schema",
      type: "lazy",
      reference: qh,
      expects: "unknown",
      async: !0,
      getter: e,
      async "~run"(t, n) {
        return (await this.getter(t.value))["~run"](t, n)
      },
    })
  }
  function $h(e, t) {
    return A({
      kind: "schema",
      type: "literal",
      reference: $h,
      expects: ue(e),
      async: !1,
      literal: e,
      message: t,
      "~run"(n, r) {
        if (Fs(n.value, this.literal)) n.typed = !0
        else b(this, "type", n, r)
        return n
      },
    })
  }
  function Uh(e, t) {
    return A({
      kind: "schema",
      type: "loose_object",
      reference: Uh,
      expects: "Object",
      async: !1,
      entries: e,
      message: t,
      "~run"(n, r) {
        let o = n.value
        if (o && typeof o === "object") {
          ;((n.typed = !0), (n.value = {}))
          for (let i in this.entries) {
            let a = this.entries[i],
              l = i in o
            if (
              l ||
              ((a.type === "exact_optional" || a.type === "optional" || a.type === "nullish") &&
                a.default !== void 0)
            ) {
              let c = l ? o[i] : me(a),
                p = a["~run"]({ value: c }, r)
              if (p.issues) {
                let f = { type: "object", origin: "value", input: o, key: i, value: c }
                for (let h of p.issues) {
                  if (h.path) h.path.unshift(f)
                  else h.path = [f]
                  n.issues?.push(h)
                }
                if (!n.issues) n.issues = p.issues
                if (r.abortEarly) {
                  n.typed = !1
                  break
                }
              }
              if (!p.typed) n.typed = !1
              n.value[i] = p.value
            } else if (a.fallback !== void 0) n.value[i] = Oe(a)
            else if (a.type !== "exact_optional" && a.type !== "optional" && a.type !== "nullish") {
              if (
                (b(this, "key", n, r, {
                  input: void 0,
                  expected: `"${i}"`,
                  path: [{ type: "object", origin: "key", input: o, key: i, value: o[i] }],
                }),
                r.abortEarly)
              )
                break
            }
          }
          if (!n.issues || !r.abortEarly) {
            for (let i in o)
              if (pn(o, i) && !Object.prototype.hasOwnProperty.call(this.entries, i))
                n.value[i] = o[i]
          }
        } else b(this, "type", n, r)
        return n
      },
    })
  }
  function Vh(e, t) {
    return A({
      kind: "schema",
      type: "loose_object",
      reference: Vh,
      expects: "Object",
      async: !0,
      entries: e,
      message: t,
      async "~run"(n, r) {
        let o = n.value
        if (o && typeof o === "object") {
          ;((n.typed = !0), (n.value = {}))
          let i = await Promise.all(
            Object.entries(this.entries).map(async ([a, l]) => {
              let c = a in o
              if (
                c ||
                ((l.type === "exact_optional" || l.type === "optional" || l.type === "nullish") &&
                  l.default !== void 0)
              ) {
                let p = c ? o[a] : await me(l)
                return [a, p, l, await l["~run"]({ value: p }, r)]
              }
              return [a, o[a], l, null]
            }),
          )
          for (let [a, l, c, p] of i)
            if (p) {
              if (p.issues) {
                let f = { type: "object", origin: "value", input: o, key: a, value: l }
                for (let h of p.issues) {
                  if (h.path) h.path.unshift(f)
                  else h.path = [f]
                  n.issues?.push(h)
                }
                if (!n.issues) n.issues = p.issues
                if (r.abortEarly) {
                  n.typed = !1
                  break
                }
              }
              if (!p.typed) n.typed = !1
              n.value[a] = p.value
            } else if (c.fallback !== void 0) n.value[a] = await Oe(c)
            else if (c.type !== "exact_optional" && c.type !== "optional" && c.type !== "nullish") {
              if (
                (b(this, "key", n, r, {
                  input: void 0,
                  expected: `"${a}"`,
                  path: [{ type: "object", origin: "key", input: o, key: a, value: l }],
                }),
                r.abortEarly)
              )
                break
            }
          if (!n.issues || !r.abortEarly) {
            for (let a in o)
              if (pn(o, a) && !Object.prototype.hasOwnProperty.call(this.entries, a))
                n.value[a] = o[a]
          }
        } else b(this, "type", n, r)
        return n
      },
    })
  }
  function Wh(e, t) {
    return A({
      kind: "schema",
      type: "loose_tuple",
      reference: Wh,
      expects: "Array",
      async: !1,
      items: e,
      message: t,
      "~run"(n, r) {
        let o = n.value
        if (Array.isArray(o)) {
          ;((n.typed = !0), (n.value = []))
          for (let i = 0; i < this.items.length; i++) {
            let a = o[i],
              l = this.items[i]["~run"]({ value: a }, r)
            if (l.issues) {
              let c = { type: "array", origin: "value", input: o, key: i, value: a }
              for (let p of l.issues) {
                if (p.path) p.path.unshift(c)
                else p.path = [c]
                n.issues?.push(p)
              }
              if (!n.issues) n.issues = l.issues
              if (r.abortEarly) {
                n.typed = !1
                break
              }
            }
            if (!l.typed) n.typed = !1
            n.value.push(l.value)
          }
          if (!n.issues || !r.abortEarly)
            for (let i = this.items.length; i < o.length; i++) n.value.push(o[i])
        } else b(this, "type", n, r)
        return n
      },
    })
  }
  function Jh(e, t) {
    return A({
      kind: "schema",
      type: "loose_tuple",
      reference: Jh,
      expects: "Array",
      async: !0,
      items: e,
      message: t,
      async "~run"(n, r) {
        let o = n.value
        if (Array.isArray(o)) {
          ;((n.typed = !0), (n.value = []))
          let i = await Promise.all(
            this.items.map(async (a, l) => {
              let c = o[l]
              return [l, c, await a["~run"]({ value: c }, r)]
            }),
          )
          for (let [a, l, c] of i) {
            if (c.issues) {
              let p = { type: "array", origin: "value", input: o, key: a, value: l }
              for (let f of c.issues) {
                if (f.path) f.path.unshift(p)
                else f.path = [p]
                n.issues?.push(f)
              }
              if (!n.issues) n.issues = c.issues
              if (r.abortEarly) {
                n.typed = !1
                break
              }
            }
            if (!c.typed) n.typed = !1
            n.value.push(c.value)
          }
          if (!n.issues || !r.abortEarly)
            for (let a = this.items.length; a < o.length; a++) n.value.push(o[a])
        } else b(this, "type", n, r)
        return n
      },
    })
  }
  function Gh(e, t, n) {
    return A({
      kind: "schema",
      type: "map",
      reference: Gh,
      expects: "Map",
      async: !1,
      key: e,
      value: t,
      message: n,
      "~run"(r, o) {
        let i = r.value
        if (i instanceof Map) {
          ;((r.typed = !0), (r.value = new Map()))
          for (let [a, l] of i) {
            let c = this.key["~run"]({ value: a }, o)
            if (c.issues) {
              let f = { type: "map", origin: "key", input: i, key: a, value: l }
              for (let h of c.issues) {
                if (h.path) h.path.unshift(f)
                else h.path = [f]
                r.issues?.push(h)
              }
              if (!r.issues) r.issues = c.issues
              if (o.abortEarly) {
                r.typed = !1
                break
              }
            }
            let p = this.value["~run"]({ value: l }, o)
            if (p.issues) {
              let f = { type: "map", origin: "value", input: i, key: a, value: l }
              for (let h of p.issues) {
                if (h.path) h.path.unshift(f)
                else h.path = [f]
                r.issues?.push(h)
              }
              if (!r.issues) r.issues = p.issues
              if (o.abortEarly) {
                r.typed = !1
                break
              }
            }
            if (!c.typed || !p.typed) r.typed = !1
            r.value.set(c.value, p.value)
          }
        } else b(this, "type", r, o)
        return r
      },
    })
  }
  function zh(e, t, n) {
    return A({
      kind: "schema",
      type: "map",
      reference: zh,
      expects: "Map",
      async: !0,
      key: e,
      value: t,
      message: n,
      async "~run"(r, o) {
        let i = r.value
        if (i instanceof Map) {
          ;((r.typed = !0), (r.value = new Map()))
          let a = await Promise.all(
            [...i].map(([l, c]) =>
              Promise.all([
                l,
                c,
                this.key["~run"]({ value: l }, o),
                this.value["~run"]({ value: c }, o),
              ]),
            ),
          )
          for (let [l, c, p, f] of a) {
            if (p.issues) {
              let h = { type: "map", origin: "key", input: i, key: l, value: c }
              for (let y of p.issues) {
                if (y.path) y.path.unshift(h)
                else y.path = [h]
                r.issues?.push(y)
              }
              if (!r.issues) r.issues = p.issues
              if (o.abortEarly) {
                r.typed = !1
                break
              }
            }
            if (f.issues) {
              let h = { type: "map", origin: "value", input: i, key: l, value: c }
              for (let y of f.issues) {
                if (y.path) y.path.unshift(h)
                else y.path = [h]
                r.issues?.push(y)
              }
              if (!r.issues) r.issues = f.issues
              if (o.abortEarly) {
                r.typed = !1
                break
              }
            }
            if (!p.typed || !f.typed) r.typed = !1
            r.value.set(p.value, f.value)
          }
        } else b(this, "type", r, o)
        return r
      },
    })
  }
  function Xh(e) {
    return A({
      kind: "schema",
      type: "nan",
      reference: Xh,
      expects: "NaN",
      async: !1,
      message: e,
      "~run"(t, n) {
        if (Number.isNaN(t.value)) t.typed = !0
        else b(this, "type", t, n)
        return t
      },
    })
  }
  function Kh(e) {
    return A({
      kind: "schema",
      type: "never",
      reference: Kh,
      expects: "never",
      async: !1,
      message: e,
      "~run"(t, n) {
        return (b(this, "type", t, n), t)
      },
    })
  }
  function Qh(e, t) {
    return A({
      kind: "schema",
      type: "non_nullable",
      reference: Qh,
      expects: "!null",
      async: !1,
      wrapped: e,
      message: t,
      "~run"(n, r) {
        if (n.value !== null) n = this.wrapped["~run"](n, r)
        if (n.value === null) b(this, "type", n, r)
        return n
      },
    })
  }
  function Yh(e, t) {
    return A({
      kind: "schema",
      type: "non_nullable",
      reference: Yh,
      expects: "!null",
      async: !0,
      wrapped: e,
      message: t,
      async "~run"(n, r) {
        if (n.value !== null) n = await this.wrapped["~run"](n, r)
        if (n.value === null) b(this, "type", n, r)
        return n
      },
    })
  }
  function Zh(e, t) {
    return A({
      kind: "schema",
      type: "non_nullish",
      reference: Zh,
      expects: "(!null & !undefined)",
      async: !1,
      wrapped: e,
      message: t,
      "~run"(n, r) {
        if (!(n.value === null || n.value === void 0)) n = this.wrapped["~run"](n, r)
        if (n.value === null || n.value === void 0) b(this, "type", n, r)
        return n
      },
    })
  }
  function em(e, t) {
    return A({
      kind: "schema",
      type: "non_nullish",
      reference: em,
      expects: "(!null & !undefined)",
      async: !0,
      wrapped: e,
      message: t,
      async "~run"(n, r) {
        if (!(n.value === null || n.value === void 0)) n = await this.wrapped["~run"](n, r)
        if (n.value === null || n.value === void 0) b(this, "type", n, r)
        return n
      },
    })
  }
  function Wa(e, t) {
    return A({
      kind: "schema",
      type: "non_optional",
      reference: Wa,
      expects: "!undefined",
      async: !1,
      wrapped: e,
      message: t,
      "~run"(n, r) {
        if (n.value !== void 0) n = this.wrapped["~run"](n, r)
        if (n.value === void 0) b(this, "type", n, r)
        return n
      },
    })
  }
  function Ja(e, t) {
    return A({
      kind: "schema",
      type: "non_optional",
      reference: Ja,
      expects: "!undefined",
      async: !0,
      wrapped: e,
      message: t,
      async "~run"(n, r) {
        if (n.value !== void 0) n = await this.wrapped["~run"](n, r)
        if (n.value === void 0) b(this, "type", n, r)
        return n
      },
    })
  }
  function tm(e) {
    return A({
      kind: "schema",
      type: "null",
      reference: tm,
      expects: "null",
      async: !1,
      message: e,
      "~run"(t, n) {
        if (t.value === null) t.typed = !0
        else b(this, "type", t, n)
        return t
      },
    })
  }
  function nm(e, t) {
    return A({
      kind: "schema",
      type: "nullable",
      reference: nm,
      expects: `(${e.expects} | null)`,
      async: !1,
      wrapped: e,
      default: t,
      "~run"(n, r) {
        if (n.value === null) {
          if (this.default !== void 0) n.value = me(this, n, r)
          if (n.value === null) return ((n.typed = !0), n)
        }
        return this.wrapped["~run"](n, r)
      },
    })
  }
  function rm(e, t) {
    return A({
      kind: "schema",
      type: "nullable",
      reference: rm,
      expects: `(${e.expects} | null)`,
      async: !0,
      wrapped: e,
      default: t,
      async "~run"(n, r) {
        if (n.value === null) {
          if (this.default !== void 0) n.value = await me(this, n, r)
          if (n.value === null) return ((n.typed = !0), n)
        }
        return this.wrapped["~run"](n, r)
      },
    })
  }
  function sm(e, t) {
    return A({
      kind: "schema",
      type: "nullish",
      reference: sm,
      expects: `(${e.expects} | null | undefined)`,
      async: !1,
      wrapped: e,
      default: t,
      "~run"(n, r) {
        if (n.value === null || n.value === void 0) {
          if (this.default !== void 0) n.value = me(this, n, r)
          if (n.value === null || n.value === void 0) return ((n.typed = !0), n)
        }
        return this.wrapped["~run"](n, r)
      },
    })
  }
  function om(e, t) {
    return A({
      kind: "schema",
      type: "nullish",
      reference: om,
      expects: `(${e.expects} | null | undefined)`,
      async: !0,
      wrapped: e,
      default: t,
      async "~run"(n, r) {
        if (n.value === null || n.value === void 0) {
          if (this.default !== void 0) n.value = await me(this, n, r)
          if (n.value === null || n.value === void 0) return ((n.typed = !0), n)
        }
        return this.wrapped["~run"](n, r)
      },
    })
  }
  function im(e) {
    return A({
      kind: "schema",
      type: "number",
      reference: im,
      expects: "number",
      async: !1,
      message: e,
      "~run"(t, n) {
        if (typeof t.value === "number" && !isNaN(t.value)) t.typed = !0
        else b(this, "type", t, n)
        return t
      },
    })
  }
  function am(e, t) {
    return A({
      kind: "schema",
      type: "object",
      reference: am,
      expects: "Object",
      async: !1,
      entries: e,
      message: t,
      "~run"(n, r) {
        let o = n.value
        if (o && typeof o === "object") {
          ;((n.typed = !0), (n.value = {}))
          for (let i in this.entries) {
            let a = this.entries[i],
              l = i in o
            if (
              l ||
              ((a.type === "exact_optional" || a.type === "optional" || a.type === "nullish") &&
                a.default !== void 0)
            ) {
              let c = l ? o[i] : me(a),
                p = a["~run"]({ value: c }, r)
              if (p.issues) {
                let f = { type: "object", origin: "value", input: o, key: i, value: c }
                for (let h of p.issues) {
                  if (h.path) h.path.unshift(f)
                  else h.path = [f]
                  n.issues?.push(h)
                }
                if (!n.issues) n.issues = p.issues
                if (r.abortEarly) {
                  n.typed = !1
                  break
                }
              }
              if (!p.typed) n.typed = !1
              n.value[i] = p.value
            } else if (a.fallback !== void 0) n.value[i] = Oe(a)
            else if (a.type !== "exact_optional" && a.type !== "optional" && a.type !== "nullish") {
              if (
                (b(this, "key", n, r, {
                  input: void 0,
                  expected: `"${i}"`,
                  path: [{ type: "object", origin: "key", input: o, key: i, value: o[i] }],
                }),
                r.abortEarly)
              )
                break
            }
          }
        } else b(this, "type", n, r)
        return n
      },
    })
  }
  function um(e, t) {
    return A({
      kind: "schema",
      type: "object",
      reference: um,
      expects: "Object",
      async: !0,
      entries: e,
      message: t,
      async "~run"(n, r) {
        let o = n.value
        if (o && typeof o === "object") {
          ;((n.typed = !0), (n.value = {}))
          let i = await Promise.all(
            Object.entries(this.entries).map(async ([a, l]) => {
              let c = a in o
              if (
                c ||
                ((l.type === "exact_optional" || l.type === "optional" || l.type === "nullish") &&
                  l.default !== void 0)
              ) {
                let p = c ? o[a] : await me(l)
                return [a, p, l, await l["~run"]({ value: p }, r)]
              }
              return [a, o[a], l, null]
            }),
          )
          for (let [a, l, c, p] of i)
            if (p) {
              if (p.issues) {
                let f = { type: "object", origin: "value", input: o, key: a, value: l }
                for (let h of p.issues) {
                  if (h.path) h.path.unshift(f)
                  else h.path = [f]
                  n.issues?.push(h)
                }
                if (!n.issues) n.issues = p.issues
                if (r.abortEarly) {
                  n.typed = !1
                  break
                }
              }
              if (!p.typed) n.typed = !1
              n.value[a] = p.value
            } else if (c.fallback !== void 0) n.value[a] = await Oe(c)
            else if (c.type !== "exact_optional" && c.type !== "optional" && c.type !== "nullish") {
              if (
                (b(this, "key", n, r, {
                  input: void 0,
                  expected: `"${a}"`,
                  path: [{ type: "object", origin: "key", input: o, key: a, value: l }],
                }),
                r.abortEarly)
              )
                break
            }
        } else b(this, "type", n, r)
        return n
      },
    })
  }
  function lm(e, t, n) {
    return A({
      kind: "schema",
      type: "object_with_rest",
      reference: lm,
      expects: "Object",
      async: !1,
      entries: e,
      rest: t,
      message: n,
      "~run"(r, o) {
        let i = r.value
        if (i && typeof i === "object") {
          ;((r.typed = !0), (r.value = {}))
          for (let a in this.entries) {
            let l = this.entries[a],
              c = a in i
            if (
              c ||
              ((l.type === "exact_optional" || l.type === "optional" || l.type === "nullish") &&
                l.default !== void 0)
            ) {
              let p = c ? i[a] : me(l),
                f = l["~run"]({ value: p }, o)
              if (f.issues) {
                let h = { type: "object", origin: "value", input: i, key: a, value: p }
                for (let y of f.issues) {
                  if (y.path) y.path.unshift(h)
                  else y.path = [h]
                  r.issues?.push(y)
                }
                if (!r.issues) r.issues = f.issues
                if (o.abortEarly) {
                  r.typed = !1
                  break
                }
              }
              if (!f.typed) r.typed = !1
              r.value[a] = f.value
            } else if (l.fallback !== void 0) r.value[a] = Oe(l)
            else if (l.type !== "exact_optional" && l.type !== "optional" && l.type !== "nullish") {
              if (
                (b(this, "key", r, o, {
                  input: void 0,
                  expected: `"${a}"`,
                  path: [{ type: "object", origin: "key", input: i, key: a, value: i[a] }],
                }),
                o.abortEarly)
              )
                break
            }
          }
          if (!r.issues || !o.abortEarly) {
            for (let a in i)
              if (pn(i, a) && !Object.prototype.hasOwnProperty.call(this.entries, a)) {
                let l = this.rest["~run"]({ value: i[a] }, o)
                if (l.issues) {
                  let c = { type: "object", origin: "value", input: i, key: a, value: i[a] }
                  for (let p of l.issues) {
                    if (p.path) p.path.unshift(c)
                    else p.path = [c]
                    r.issues?.push(p)
                  }
                  if (!r.issues) r.issues = l.issues
                  if (o.abortEarly) {
                    r.typed = !1
                    break
                  }
                }
                if (!l.typed) r.typed = !1
                r.value[a] = l.value
              }
          }
        } else b(this, "type", r, o)
        return r
      },
    })
  }
  function cm(e, t, n) {
    return A({
      kind: "schema",
      type: "object_with_rest",
      reference: cm,
      expects: "Object",
      async: !0,
      entries: e,
      rest: t,
      message: n,
      async "~run"(r, o) {
        let i = r.value
        if (i && typeof i === "object") {
          ;((r.typed = !0), (r.value = {}))
          let [a, l] = await Promise.all([
            Promise.all(
              Object.entries(this.entries).map(async ([c, p]) => {
                let f = c in i
                if (
                  f ||
                  ((p.type === "exact_optional" || p.type === "optional" || p.type === "nullish") &&
                    p.default !== void 0)
                ) {
                  let h = f ? i[c] : await me(p)
                  return [c, h, p, await p["~run"]({ value: h }, o)]
                }
                return [c, i[c], p, null]
              }),
            ),
            Promise.all(
              Object.entries(i)
                .filter(([c]) => pn(i, c) && !Object.prototype.hasOwnProperty.call(this.entries, c))
                .map(async ([c, p]) => [c, p, await this.rest["~run"]({ value: p }, o)]),
            ),
          ])
          for (let [c, p, f, h] of a)
            if (h) {
              if (h.issues) {
                let y = { type: "object", origin: "value", input: i, key: c, value: p }
                for (let g of h.issues) {
                  if (g.path) g.path.unshift(y)
                  else g.path = [y]
                  r.issues?.push(g)
                }
                if (!r.issues) r.issues = h.issues
                if (o.abortEarly) {
                  r.typed = !1
                  break
                }
              }
              if (!h.typed) r.typed = !1
              r.value[c] = h.value
            } else if (f.fallback !== void 0) r.value[c] = await Oe(f)
            else if (f.type !== "exact_optional" && f.type !== "optional" && f.type !== "nullish") {
              if (
                (b(this, "key", r, o, {
                  input: void 0,
                  expected: `"${c}"`,
                  path: [{ type: "object", origin: "key", input: i, key: c, value: p }],
                }),
                o.abortEarly)
              )
                break
            }
          if (!r.issues || !o.abortEarly)
            for (let [c, p, f] of l) {
              if (f.issues) {
                let h = { type: "object", origin: "value", input: i, key: c, value: p }
                for (let y of f.issues) {
                  if (y.path) y.path.unshift(h)
                  else y.path = [h]
                  r.issues?.push(y)
                }
                if (!r.issues) r.issues = f.issues
                if (o.abortEarly) {
                  r.typed = !1
                  break
                }
              }
              if (!f.typed) r.typed = !1
              r.value[c] = f.value
            }
        } else b(this, "type", r, o)
        return r
      },
    })
  }
  function Ga(e, t) {
    return A({
      kind: "schema",
      type: "optional",
      reference: Ga,
      expects: `(${e.expects} | undefined)`,
      async: !1,
      wrapped: e,
      default: t,
      "~run"(n, r) {
        if (n.value === void 0) {
          if (this.default !== void 0) n.value = me(this, n, r)
          if (n.value === void 0) return ((n.typed = !0), n)
        }
        return this.wrapped["~run"](n, r)
      },
    })
  }
  function za(e, t) {
    return A({
      kind: "schema",
      type: "optional",
      reference: za,
      expects: `(${e.expects} | undefined)`,
      async: !0,
      wrapped: e,
      default: t,
      async "~run"(n, r) {
        if (n.value === void 0) {
          if (this.default !== void 0) n.value = await me(this, n, r)
          if (n.value === void 0) return ((n.typed = !0), n)
        }
        return this.wrapped["~run"](n, r)
      },
    })
  }
  function Xa(e, t) {
    return A({
      kind: "schema",
      type: "picklist",
      reference: Xa,
      expects: Ce(e.map(ue), "|"),
      async: !1,
      options: e,
      message: t,
      "~run"(n, r) {
        if (this.options.includes(n.value)) n.typed = !0
        else b(this, "type", n, r)
        return n
      },
    })
  }
  function pm(e) {
    return A({
      kind: "schema",
      type: "promise",
      reference: pm,
      expects: "Promise",
      async: !1,
      message: e,
      "~run"(t, n) {
        if (t.value instanceof Promise) t.typed = !0
        else b(this, "type", t, n)
        return t
      },
    })
  }
  function fm(e, t, n) {
    return A({
      kind: "schema",
      type: "record",
      reference: fm,
      expects: "Object",
      async: !1,
      key: e,
      value: t,
      message: n,
      "~run"(r, o) {
        let i = r.value
        if (i && typeof i === "object") {
          ;((r.typed = !0), (r.value = {}))
          for (let a in i)
            if (pn(i, a)) {
              let l = i[a],
                c = this.key["~run"]({ value: a }, o)
              if (c.issues) {
                let f = { type: "object", origin: "key", input: i, key: a, value: l }
                for (let h of c.issues) ((h.path = [f]), r.issues?.push(h))
                if (!r.issues) r.issues = c.issues
                if (o.abortEarly) {
                  r.typed = !1
                  break
                }
              }
              let p = this.value["~run"]({ value: l }, o)
              if (p.issues) {
                let f = { type: "object", origin: "value", input: i, key: a, value: l }
                for (let h of p.issues) {
                  if (h.path) h.path.unshift(f)
                  else h.path = [f]
                  r.issues?.push(h)
                }
                if (!r.issues) r.issues = p.issues
                if (o.abortEarly) {
                  r.typed = !1
                  break
                }
              }
              if (!c.typed || !p.typed) r.typed = !1
              if (c.typed) r.value[c.value] = p.value
            }
        } else b(this, "type", r, o)
        return r
      },
    })
  }
  function dm(e, t, n) {
    return A({
      kind: "schema",
      type: "record",
      reference: dm,
      expects: "Object",
      async: !0,
      key: e,
      value: t,
      message: n,
      async "~run"(r, o) {
        let i = r.value
        if (i && typeof i === "object") {
          ;((r.typed = !0), (r.value = {}))
          let a = await Promise.all(
            Object.entries(i)
              .filter(([l]) => pn(i, l))
              .map(([l, c]) =>
                Promise.all([
                  l,
                  c,
                  this.key["~run"]({ value: l }, o),
                  this.value["~run"]({ value: c }, o),
                ]),
              ),
          )
          for (let [l, c, p, f] of a) {
            if (p.issues) {
              let h = { type: "object", origin: "key", input: i, key: l, value: c }
              for (let y of p.issues) ((y.path = [h]), r.issues?.push(y))
              if (!r.issues) r.issues = p.issues
              if (o.abortEarly) {
                r.typed = !1
                break
              }
            }
            if (f.issues) {
              let h = { type: "object", origin: "value", input: i, key: l, value: c }
              for (let y of f.issues) {
                if (y.path) y.path.unshift(h)
                else y.path = [h]
                r.issues?.push(y)
              }
              if (!r.issues) r.issues = f.issues
              if (o.abortEarly) {
                r.typed = !1
                break
              }
            }
            if (!p.typed || !f.typed) r.typed = !1
            if (p.typed) r.value[p.value] = f.value
          }
        } else b(this, "type", r, o)
        return r
      },
    })
  }
  function hm(e, t) {
    return A({
      kind: "schema",
      type: "set",
      reference: hm,
      expects: "Set",
      async: !1,
      value: e,
      message: t,
      "~run"(n, r) {
        let o = n.value
        if (o instanceof Set) {
          ;((n.typed = !0), (n.value = new Set()))
          for (let i of o) {
            let a = this.value["~run"]({ value: i }, r)
            if (a.issues) {
              let l = { type: "set", origin: "value", input: o, key: null, value: i }
              for (let c of a.issues) {
                if (c.path) c.path.unshift(l)
                else c.path = [l]
                n.issues?.push(c)
              }
              if (!n.issues) n.issues = a.issues
              if (r.abortEarly) {
                n.typed = !1
                break
              }
            }
            if (!a.typed) n.typed = !1
            n.value.add(a.value)
          }
        } else b(this, "type", n, r)
        return n
      },
    })
  }
  function mm(e, t) {
    return A({
      kind: "schema",
      type: "set",
      reference: mm,
      expects: "Set",
      async: !0,
      value: e,
      message: t,
      async "~run"(n, r) {
        let o = n.value
        if (o instanceof Set) {
          ;((n.typed = !0), (n.value = new Set()))
          let i = await Promise.all(
            [...o].map(async (a) => [a, await this.value["~run"]({ value: a }, r)]),
          )
          for (let [a, l] of i) {
            if (l.issues) {
              let c = { type: "set", origin: "value", input: o, key: null, value: a }
              for (let p of l.issues) {
                if (p.path) p.path.unshift(c)
                else p.path = [c]
                n.issues?.push(p)
              }
              if (!n.issues) n.issues = l.issues
              if (r.abortEarly) {
                n.typed = !1
                break
              }
            }
            if (!l.typed) n.typed = !1
            n.value.add(l.value)
          }
        } else b(this, "type", n, r)
        return n
      },
    })
  }
  function ym(e, t) {
    return A({
      kind: "schema",
      type: "strict_object",
      reference: ym,
      expects: "Object",
      async: !1,
      entries: e,
      message: t,
      "~run"(n, r) {
        let o = n.value
        if (o && typeof o === "object") {
          ;((n.typed = !0), (n.value = {}))
          for (let i in this.entries) {
            let a = this.entries[i],
              l = i in o
            if (
              l ||
              ((a.type === "exact_optional" || a.type === "optional" || a.type === "nullish") &&
                a.default !== void 0)
            ) {
              let c = l ? o[i] : me(a),
                p = a["~run"]({ value: c }, r)
              if (p.issues) {
                let f = { type: "object", origin: "value", input: o, key: i, value: c }
                for (let h of p.issues) {
                  if (h.path) h.path.unshift(f)
                  else h.path = [f]
                  n.issues?.push(h)
                }
                if (!n.issues) n.issues = p.issues
                if (r.abortEarly) {
                  n.typed = !1
                  break
                }
              }
              if (!p.typed) n.typed = !1
              n.value[i] = p.value
            } else if (a.fallback !== void 0) n.value[i] = Oe(a)
            else if (a.type !== "exact_optional" && a.type !== "optional" && a.type !== "nullish") {
              if (
                (b(this, "key", n, r, {
                  input: void 0,
                  expected: `"${i}"`,
                  path: [{ type: "object", origin: "key", input: o, key: i, value: o[i] }],
                }),
                r.abortEarly)
              )
                break
            }
          }
          if (!n.issues || !r.abortEarly) {
            for (let i in o)
              if (!Object.prototype.hasOwnProperty.call(this.entries, i)) {
                b(this, "key", n, r, {
                  input: i,
                  expected: "never",
                  path: [{ type: "object", origin: "key", input: o, key: i, value: o[i] }],
                })
                break
              }
          }
        } else b(this, "type", n, r)
        return n
      },
    })
  }
  function gm(e, t) {
    return A({
      kind: "schema",
      type: "strict_object",
      reference: gm,
      expects: "Object",
      async: !0,
      entries: e,
      message: t,
      async "~run"(n, r) {
        let o = n.value
        if (o && typeof o === "object") {
          ;((n.typed = !0), (n.value = {}))
          let i = await Promise.all(
            Object.entries(this.entries).map(async ([a, l]) => {
              let c = a in o
              if (
                c ||
                ((l.type === "exact_optional" || l.type === "optional" || l.type === "nullish") &&
                  l.default !== void 0)
              ) {
                let p = c ? o[a] : await me(l)
                return [a, p, l, await l["~run"]({ value: p }, r)]
              }
              return [a, o[a], l, null]
            }),
          )
          for (let [a, l, c, p] of i)
            if (p) {
              if (p.issues) {
                let f = { type: "object", origin: "value", input: o, key: a, value: l }
                for (let h of p.issues) {
                  if (h.path) h.path.unshift(f)
                  else h.path = [f]
                  n.issues?.push(h)
                }
                if (!n.issues) n.issues = p.issues
                if (r.abortEarly) {
                  n.typed = !1
                  break
                }
              }
              if (!p.typed) n.typed = !1
              n.value[a] = p.value
            } else if (c.fallback !== void 0) n.value[a] = await Oe(c)
            else if (c.type !== "exact_optional" && c.type !== "optional" && c.type !== "nullish") {
              if (
                (b(this, "key", n, r, {
                  input: void 0,
                  expected: `"${a}"`,
                  path: [{ type: "object", origin: "key", input: o, key: a, value: l }],
                }),
                r.abortEarly)
              )
                break
            }
          if (!n.issues || !r.abortEarly) {
            for (let a in o)
              if (!Object.prototype.hasOwnProperty.call(this.entries, a)) {
                b(this, "key", n, r, {
                  input: a,
                  expected: "never",
                  path: [{ type: "object", origin: "key", input: o, key: a, value: o[a] }],
                })
                break
              }
          }
        } else b(this, "type", n, r)
        return n
      },
    })
  }
  function km(e, t) {
    return A({
      kind: "schema",
      type: "strict_tuple",
      reference: km,
      expects: "Array",
      async: !1,
      items: e,
      message: t,
      "~run"(n, r) {
        let o = n.value
        if (Array.isArray(o)) {
          ;((n.typed = !0), (n.value = []))
          for (let i = 0; i < this.items.length; i++) {
            let a = o[i],
              l = this.items[i]["~run"]({ value: a }, r)
            if (l.issues) {
              let c = { type: "array", origin: "value", input: o, key: i, value: a }
              for (let p of l.issues) {
                if (p.path) p.path.unshift(c)
                else p.path = [c]
                n.issues?.push(p)
              }
              if (!n.issues) n.issues = l.issues
              if (r.abortEarly) {
                n.typed = !1
                break
              }
            }
            if (!l.typed) n.typed = !1
            n.value.push(l.value)
          }
          if (!(n.issues && r.abortEarly) && this.items.length < o.length)
            b(this, "type", n, r, {
              input: o[this.items.length],
              expected: "never",
              path: [
                {
                  type: "array",
                  origin: "value",
                  input: o,
                  key: this.items.length,
                  value: o[this.items.length],
                },
              ],
            })
        } else b(this, "type", n, r)
        return n
      },
    })
  }
  function xm(e, t) {
    return A({
      kind: "schema",
      type: "strict_tuple",
      reference: xm,
      expects: "Array",
      async: !0,
      items: e,
      message: t,
      async "~run"(n, r) {
        let o = n.value
        if (Array.isArray(o)) {
          ;((n.typed = !0), (n.value = []))
          let i = await Promise.all(
            this.items.map(async (a, l) => {
              let c = o[l]
              return [l, c, await a["~run"]({ value: c }, r)]
            }),
          )
          for (let [a, l, c] of i) {
            if (c.issues) {
              let p = { type: "array", origin: "value", input: o, key: a, value: l }
              for (let f of c.issues) {
                if (f.path) f.path.unshift(p)
                else f.path = [p]
                n.issues?.push(f)
              }
              if (!n.issues) n.issues = c.issues
              if (r.abortEarly) {
                n.typed = !1
                break
              }
            }
            if (!c.typed) n.typed = !1
            n.value.push(c.value)
          }
          if (!(n.issues && r.abortEarly) && this.items.length < o.length)
            b(this, "type", n, r, {
              input: o[this.items.length],
              expected: "never",
              path: [
                {
                  type: "array",
                  origin: "value",
                  input: o,
                  key: this.items.length,
                  value: o[this.items.length],
                },
              ],
            })
        } else b(this, "type", n, r)
        return n
      },
    })
  }
  function bm(e) {
    return A({
      kind: "schema",
      type: "string",
      reference: bm,
      expects: "string",
      async: !1,
      message: e,
      "~run"(t, n) {
        if (typeof t.value === "string") t.typed = !0
        else b(this, "type", t, n)
        return t
      },
    })
  }
  function wm(e) {
    return A({
      kind: "schema",
      type: "symbol",
      reference: wm,
      expects: "symbol",
      async: !1,
      message: e,
      "~run"(t, n) {
        if (typeof t.value === "symbol") t.typed = !0
        else b(this, "type", t, n)
        return t
      },
    })
  }
  function vm(e, t) {
    return A({
      kind: "schema",
      type: "tuple",
      reference: vm,
      expects: "Array",
      async: !1,
      items: e,
      message: t,
      "~run"(n, r) {
        let o = n.value
        if (Array.isArray(o)) {
          ;((n.typed = !0), (n.value = []))
          for (let i = 0; i < this.items.length; i++) {
            let a = o[i],
              l = this.items[i]["~run"]({ value: a }, r)
            if (l.issues) {
              let c = { type: "array", origin: "value", input: o, key: i, value: a }
              for (let p of l.issues) {
                if (p.path) p.path.unshift(c)
                else p.path = [c]
                n.issues?.push(p)
              }
              if (!n.issues) n.issues = l.issues
              if (r.abortEarly) {
                n.typed = !1
                break
              }
            }
            if (!l.typed) n.typed = !1
            n.value.push(l.value)
          }
        } else b(this, "type", n, r)
        return n
      },
    })
  }
  function Rm(e, t) {
    return A({
      kind: "schema",
      type: "tuple",
      reference: Rm,
      expects: "Array",
      async: !0,
      items: e,
      message: t,
      async "~run"(n, r) {
        let o = n.value
        if (Array.isArray(o)) {
          ;((n.typed = !0), (n.value = []))
          let i = await Promise.all(
            this.items.map(async (a, l) => {
              let c = o[l]
              return [l, c, await a["~run"]({ value: c }, r)]
            }),
          )
          for (let [a, l, c] of i) {
            if (c.issues) {
              let p = { type: "array", origin: "value", input: o, key: a, value: l }
              for (let f of c.issues) {
                if (f.path) f.path.unshift(p)
                else f.path = [p]
                n.issues?.push(f)
              }
              if (!n.issues) n.issues = c.issues
              if (r.abortEarly) {
                n.typed = !1
                break
              }
            }
            if (!c.typed) n.typed = !1
            n.value.push(c.value)
          }
        } else b(this, "type", n, r)
        return n
      },
    })
  }
  function Sm(e, t, n) {
    return A({
      kind: "schema",
      type: "tuple_with_rest",
      reference: Sm,
      expects: "Array",
      async: !1,
      items: e,
      rest: t,
      message: n,
      "~run"(r, o) {
        let i = r.value
        if (Array.isArray(i)) {
          ;((r.typed = !0), (r.value = []))
          for (let a = 0; a < this.items.length; a++) {
            let l = i[a],
              c = this.items[a]["~run"]({ value: l }, o)
            if (c.issues) {
              let p = { type: "array", origin: "value", input: i, key: a, value: l }
              for (let f of c.issues) {
                if (f.path) f.path.unshift(p)
                else f.path = [p]
                r.issues?.push(f)
              }
              if (!r.issues) r.issues = c.issues
              if (o.abortEarly) {
                r.typed = !1
                break
              }
            }
            if (!c.typed) r.typed = !1
            r.value.push(c.value)
          }
          if (!r.issues || !o.abortEarly)
            for (let a = this.items.length; a < i.length; a++) {
              let l = i[a],
                c = this.rest["~run"]({ value: l }, o)
              if (c.issues) {
                let p = { type: "array", origin: "value", input: i, key: a, value: l }
                for (let f of c.issues) {
                  if (f.path) f.path.unshift(p)
                  else f.path = [p]
                  r.issues?.push(f)
                }
                if (!r.issues) r.issues = c.issues
                if (o.abortEarly) {
                  r.typed = !1
                  break
                }
              }
              if (!c.typed) r.typed = !1
              r.value.push(c.value)
            }
        } else b(this, "type", r, o)
        return r
      },
    })
  }
  function _m(e, t, n) {
    return A({
      kind: "schema",
      type: "tuple_with_rest",
      reference: _m,
      expects: "Array",
      async: !0,
      items: e,
      rest: t,
      message: n,
      async "~run"(r, o) {
        let i = r.value
        if (Array.isArray(i)) {
          ;((r.typed = !0), (r.value = []))
          let [a, l] = await Promise.all([
            Promise.all(
              this.items.map(async (c, p) => {
                let f = i[p]
                return [p, f, await c["~run"]({ value: f }, o)]
              }),
            ),
            Promise.all(
              i
                .slice(this.items.length)
                .map(async (c, p) => [
                  p + this.items.length,
                  c,
                  await this.rest["~run"]({ value: c }, o),
                ]),
            ),
          ])
          for (let [c, p, f] of a) {
            if (f.issues) {
              let h = { type: "array", origin: "value", input: i, key: c, value: p }
              for (let y of f.issues) {
                if (y.path) y.path.unshift(h)
                else y.path = [h]
                r.issues?.push(y)
              }
              if (!r.issues) r.issues = f.issues
              if (o.abortEarly) {
                r.typed = !1
                break
              }
            }
            if (!f.typed) r.typed = !1
            r.value.push(f.value)
          }
          if (!r.issues || !o.abortEarly)
            for (let [c, p, f] of l) {
              if (f.issues) {
                let h = { type: "array", origin: "value", input: i, key: c, value: p }
                for (let y of f.issues) {
                  if (y.path) y.path.unshift(h)
                  else y.path = [h]
                  r.issues?.push(y)
                }
                if (!r.issues) r.issues = f.issues
                if (o.abortEarly) {
                  r.typed = !1
                  break
                }
              }
              if (!f.typed) r.typed = !1
              r.value.push(f.value)
            }
        } else b(this, "type", r, o)
        return r
      },
    })
  }
  function Tm(e) {
    return A({
      kind: "schema",
      type: "undefined",
      reference: Tm,
      expects: "undefined",
      async: !1,
      message: e,
      "~run"(t, n) {
        if (t.value === void 0) t.typed = !0
        else b(this, "type", t, n)
        return t
      },
    })
  }
  function Em(e, t) {
    return A({
      kind: "schema",
      type: "undefinedable",
      reference: Em,
      expects: `(${e.expects} | undefined)`,
      async: !1,
      wrapped: e,
      default: t,
      "~run"(n, r) {
        if (n.value === void 0) {
          if (this.default !== void 0) n.value = me(this, n, r)
          if (n.value === void 0) return ((n.typed = !0), n)
        }
        return this.wrapped["~run"](n, r)
      },
    })
  }
  function Im(e, t) {
    return A({
      kind: "schema",
      type: "undefinedable",
      reference: Im,
      expects: `(${e.expects} | undefined)`,
      async: !0,
      wrapped: e,
      default: t,
      async "~run"(n, r) {
        if (n.value === void 0) {
          if (this.default !== void 0) n.value = await me(this, n, r)
          if (n.value === void 0) return ((n.typed = !0), n)
        }
        return this.wrapped["~run"](n, r)
      },
    })
  }
  function qs(e) {
    let t
    if (e)
      for (let n of e)
        if (t) for (let r of n.issues) t.push(r)
        else t = n.issues
    return t
  }
  function Am(e, t) {
    return A({
      kind: "schema",
      type: "union",
      reference: Am,
      expects: Ce(
        e.map((n) => n.expects),
        "|",
      ),
      async: !1,
      options: e,
      message: t,
      "~run"(n, r) {
        let o, i, a
        for (let l of this.options) {
          let c = l["~run"]({ value: n.value }, r)
          if (c.typed)
            if (c.issues)
              if (i) i.push(c)
              else i = [c]
            else {
              o = c
              break
            }
          else if (a) a.push(c)
          else a = [c]
        }
        if (o) return o
        if (i) {
          if (i.length === 1) return i[0]
          ;(b(this, "type", n, r, { issues: qs(i) }), (n.typed = !0))
        } else if (a?.length === 1) return a[0]
        else b(this, "type", n, r, { issues: qs(a) })
        return n
      },
    })
  }
  function Pm(e, t) {
    return A({
      kind: "schema",
      type: "union",
      reference: Pm,
      expects: Ce(
        e.map((n) => n.expects),
        "|",
      ),
      async: !0,
      options: e,
      message: t,
      async "~run"(n, r) {
        let o, i, a
        for (let l of this.options) {
          let c = await l["~run"]({ value: n.value }, r)
          if (c.typed)
            if (c.issues)
              if (i) i.push(c)
              else i = [c]
            else {
              o = c
              break
            }
          else if (a) a.push(c)
          else a = [c]
        }
        if (o) return o
        if (i) {
          if (i.length === 1) return i[0]
          ;(b(this, "type", n, r, { issues: qs(i) }), (n.typed = !0))
        } else if (a?.length === 1) return a[0]
        else b(this, "type", n, r, { issues: qs(a) })
        return n
      },
    })
  }
  function Cm() {
    return A({
      kind: "schema",
      type: "unknown",
      reference: Cm,
      expects: "unknown",
      async: !1,
      "~run"(e) {
        return ((e.typed = !0), e)
      },
    })
  }
  function Om(e, t, n) {
    return A({
      kind: "schema",
      type: "variant",
      reference: Om,
      expects: "Object",
      async: !1,
      key: e,
      options: t,
      message: n,
      "~run"(r, o) {
        let i = r.value
        if (i && typeof i === "object") {
          let a,
            l = 0,
            c = this.key,
            p = [],
            f = (h, y) => {
              for (let g of h.options) {
                if (g.type === "variant") f(g, new Set(y).add(g.key))
                else {
                  let x = !0,
                    w = 0
                  for (let R of y) {
                    let T = g.entries[R]
                    if (
                      R in i
                        ? T["~run"]({ typed: !1, value: i[R] }, Us).issues
                        : T.type !== "exact_optional" &&
                          T.type !== "optional" &&
                          T.type !== "nullish"
                    ) {
                      if (((x = !1), c !== R && (l < w || (l === w && R in i && !(c in i)))))
                        ((l = w), (c = R), (p = []))
                      if (c === R) p.push(g.entries[R].expects)
                      break
                    }
                    w++
                  }
                  if (x) {
                    let R = g["~run"]({ value: i }, o)
                    if (!a || (!a.typed && R.typed)) a = R
                  }
                }
                if (a && !a.issues) break
              }
            }
          if ((f(this, new Set([this.key])), a)) return a
          b(this, "type", r, o, {
            input: i[c],
            expected: Ce(p, "|"),
            path: [{ type: "object", origin: "value", input: i, key: c, value: i[c] }],
          })
        } else b(this, "type", r, o)
        return r
      },
    })
  }
  function Bm(e, t, n) {
    return A({
      kind: "schema",
      type: "variant",
      reference: Bm,
      expects: "Object",
      async: !0,
      key: e,
      options: t,
      message: n,
      async "~run"(r, o) {
        let i = r.value
        if (i && typeof i === "object") {
          let a,
            l = 0,
            c = this.key,
            p = [],
            f = async (h, y) => {
              for (let g of h.options) {
                if (g.type === "variant") await f(g, new Set(y).add(g.key))
                else {
                  let x = !0,
                    w = 0
                  for (let R of y) {
                    let T = g.entries[R]
                    if (
                      R in i
                        ? (await T["~run"]({ typed: !1, value: i[R] }, Us)).issues
                        : T.type !== "exact_optional" &&
                          T.type !== "optional" &&
                          T.type !== "nullish"
                    ) {
                      if (((x = !1), c !== R && (l < w || (l === w && R in i && !(c in i)))))
                        ((l = w), (c = R), (p = []))
                      if (c === R) p.push(g.entries[R].expects)
                      break
                    }
                    w++
                  }
                  if (x) {
                    let R = await g["~run"]({ value: i }, o)
                    if (!a || (!a.typed && R.typed)) a = R
                  }
                }
                if (a && !a.issues) break
              }
            }
          if ((await f(this, new Set([this.key])), a)) return a
          b(this, "type", r, o, {
            input: i[c],
            expected: Ce(p, "|"),
            path: [{ type: "object", origin: "value", input: i, key: c, value: i[c] }],
          })
        } else b(this, "type", r, o)
        return r
      },
    })
  }
  function Nm(e) {
    return A({
      kind: "schema",
      type: "void",
      reference: Nm,
      expects: "void",
      async: !1,
      message: e,
      "~run"(t, n) {
        if (t.value === void 0) t.typed = !0
        else b(this, "type", t, n)
        return t
      },
    })
  }
  function gw(e, t) {
    return Xa(Object.keys(e.entries), t)
  }
  function kw(e, t) {
    return A({
      ...e,
      "~run"(n, r) {
        return e["~run"](n, { ...r, message: t })
      },
    })
  }
  function xw(e, t) {
    let n = { ...e.entries }
    for (let r of t) delete n[r]
    return A({ ...e, entries: n })
  }
  function Dm(e, t, n) {
    let r = e["~run"]({ value: t }, On(n))
    if (r.issues) throw new yt(r.issues)
    return r.value
  }
  async function Lm(e, t, n) {
    let r = await e["~run"]({ value: t }, On(n))
    if (r.issues) throw new yt(r.issues)
    return r.value
  }
  function bw(e, t) {
    let n = (r) => Dm(e, r, t)
    return ((n.schema = e), (n.config = t), n)
  }
  function ww(e, t) {
    let n = (r) => Lm(e, r, t)
    return ((n.schema = e), (n.config = t), n)
  }
  function vw(e, t) {
    let n = {}
    for (let r in e.entries) n[r] = !t || t.includes(r) ? Ga(e.entries[r]) : e.entries[r]
    return A({ ...e, entries: n })
  }
  function Rw(e, t) {
    let n = {}
    for (let r in e.entries) n[r] = !t || t.includes(r) ? za(e.entries[r]) : e.entries[r]
    return A({ ...e, entries: n })
  }
  function Sw(e, t) {
    let n = {}
    for (let r of t) n[r] = e.entries[r]
    return A({ ...e, entries: n })
  }
  function _w(...e) {
    return A({
      ...e[0],
      pipe: e,
      "~run"(t, n) {
        for (let r of e)
          if (r.kind !== "metadata") {
            if (t.issues && (r.kind === "schema" || r.kind === "transformation")) {
              t.typed = !1
              break
            }
            if (!t.issues || (!n.abortEarly && !n.abortPipeEarly)) t = r["~run"](t, n)
          }
        return t
      },
    })
  }
  function Tw(...e) {
    return A({
      ...e[0],
      pipe: e,
      async: !0,
      async "~run"(t, n) {
        for (let r of e)
          if (r.kind !== "metadata") {
            if (t.issues && (r.kind === "schema" || r.kind === "transformation")) {
              t.typed = !1
              break
            }
            if (!t.issues || (!n.abortEarly && !n.abortPipeEarly)) t = await r["~run"](t, n)
          }
        return t
      },
    })
  }
  function Ew(e, t, n) {
    let r = Array.isArray(t) ? t : void 0,
      o = Array.isArray(t) ? n : t,
      i = {}
    for (let a in e.entries) i[a] = !r || r.includes(a) ? Wa(e.entries[a], o) : e.entries[a]
    return A({ ...e, entries: i })
  }
  function Iw(e, t, n) {
    let r = Array.isArray(t) ? t : void 0,
      o = Array.isArray(t) ? n : t,
      i = {}
    for (let a in e.entries) i[a] = !r || r.includes(a) ? Ja(e.entries[a], o) : e.entries[a]
    return A({ ...e, entries: i })
  }
  function Mm(e, t, n) {
    let r = e["~run"]({ value: t }, On(n))
    return { typed: r.typed, success: !r.issues, output: r.value, issues: r.issues }
  }
  async function jm(e, t, n) {
    let r = await e["~run"]({ value: t }, On(n))
    return { typed: r.typed, success: !r.issues, output: r.value, issues: r.issues }
  }
  function Aw(e, t) {
    let n = (r) => Mm(e, r, t)
    return ((n.schema = e), (n.config = t), n)
  }
  function Pw(e, t) {
    let n = (r) => jm(e, r, t)
    return ((n.schema = e), (n.config = t), n)
  }
  function Cw(e) {
    let t = ""
    for (let n of e) {
      if (t)
        t += `
`
      t += `× ${n.message}`
      let r = Va(n)
      if (r)
        t += `
  → at ${r}`
    }
    return t
  }
  function Ow(e) {
    return e.wrapped
  }
  var Fm = {
    "@bunnyts/core": Ea,
    "@bunnyts/cors": Aa,
    "@bunnyts/etag": Ca,
    "@bunnyts/auth": Ia,
    "@bunnyts/openapi": Na,
    "@bunnyts/openapi-valibot": La,
    valibot: Ka,
  }
  var m
  ;(function (e) {
    e[(e.NONE = 0)] = "NONE"
    let n = 1
    e[(e._abstract = n)] = "_abstract"
    let r = n + 1
    e[(e._accessor = r)] = "_accessor"
    let o = r + 1
    e[(e._as = o)] = "_as"
    let i = o + 1
    e[(e._assert = i)] = "_assert"
    let a = i + 1
    e[(e._asserts = a)] = "_asserts"
    let l = a + 1
    e[(e._async = l)] = "_async"
    let c = l + 1
    e[(e._await = c)] = "_await"
    let p = c + 1
    e[(e._checks = p)] = "_checks"
    let f = p + 1
    e[(e._constructor = f)] = "_constructor"
    let h = f + 1
    e[(e._declare = h)] = "_declare"
    let y = h + 1
    e[(e._enum = y)] = "_enum"
    let g = y + 1
    e[(e._exports = g)] = "_exports"
    let x = g + 1
    e[(e._from = x)] = "_from"
    let w = x + 1
    e[(e._get = w)] = "_get"
    let R = w + 1
    e[(e._global = R)] = "_global"
    let T = R + 1
    e[(e._implements = T)] = "_implements"
    let I = T + 1
    e[(e._infer = I)] = "_infer"
    let H = I + 1
    e[(e._interface = H)] = "_interface"
    let W = H + 1
    e[(e._is = W)] = "_is"
    let q = W + 1
    e[(e._keyof = q)] = "_keyof"
    let ee = q + 1
    e[(e._mixins = ee)] = "_mixins"
    let K = ee + 1
    e[(e._module = K)] = "_module"
    let ie = K + 1
    e[(e._namespace = ie)] = "_namespace"
    let _e = ie + 1
    e[(e._of = _e)] = "_of"
    let Et = _e + 1
    e[(e._opaque = Et)] = "_opaque"
    let it = Et + 1
    e[(e._out = it)] = "_out"
    let Xe = it + 1
    e[(e._override = Xe)] = "_override"
    let at = Xe + 1
    e[(e._private = at)] = "_private"
    let ut = at + 1
    e[(e._protected = ut)] = "_protected"
    let lt = ut + 1
    e[(e._proto = lt)] = "_proto"
    let It = lt + 1
    e[(e._public = It)] = "_public"
    let At = It + 1
    e[(e._readonly = At)] = "_readonly"
    let ct = At + 1
    e[(e._require = ct)] = "_require"
    let pt = ct + 1
    e[(e._satisfies = pt)] = "_satisfies"
    let Ke = pt + 1
    e[(e._set = Ke)] = "_set"
    let P = Ke + 1
    e[(e._static = P)] = "_static"
    let J = P + 1
    e[(e._symbol = J)] = "_symbol"
    let te = J + 1
    e[(e._type = te)] = "_type"
    let Z = te + 1
    e[(e._unique = Z)] = "_unique"
    let X = Z + 1
    e[(e._using = X)] = "_using"
  })(m || (m = {}))
  var s
  ;(function (e) {
    e[(e.PRECEDENCE_MASK = 15)] = "PRECEDENCE_MASK"
    let n = 16
    e[(e.IS_KEYWORD = n)] = "IS_KEYWORD"
    let r = 32
    e[(e.IS_ASSIGN = r)] = "IS_ASSIGN"
    let o = 64
    e[(e.IS_RIGHT_ASSOCIATIVE = o)] = "IS_RIGHT_ASSOCIATIVE"
    let i = 128
    e[(e.IS_PREFIX = i)] = "IS_PREFIX"
    let a = 256
    e[(e.IS_POSTFIX = a)] = "IS_POSTFIX"
    let l = 512
    e[(e.IS_EXPRESSION_START = l)] = "IS_EXPRESSION_START"
    let c = 512
    e[(e.num = c)] = "num"
    let p = 1536
    e[(e.bigint = p)] = "bigint"
    let f = 2560
    e[(e.decimal = f)] = "decimal"
    let h = 3584
    e[(e.regexp = h)] = "regexp"
    let y = 4608
    e[(e.string = y)] = "string"
    let g = 5632
    e[(e.name = g)] = "name"
    let x = 6144
    e[(e.eof = x)] = "eof"
    let w = 7680
    e[(e.bracketL = w)] = "bracketL"
    let R = 8192
    e[(e.bracketR = R)] = "bracketR"
    let T = 9728
    e[(e.braceL = T)] = "braceL"
    let I = 10752
    e[(e.braceBarL = I)] = "braceBarL"
    let H = 11264
    e[(e.braceR = H)] = "braceR"
    let W = 12288
    e[(e.braceBarR = W)] = "braceBarR"
    let q = 13824
    e[(e.parenL = q)] = "parenL"
    let ee = 14336
    e[(e.parenR = ee)] = "parenR"
    let K = 15360
    e[(e.comma = K)] = "comma"
    let ie = 16384
    e[(e.semi = ie)] = "semi"
    let _e = 17408
    e[(e.colon = _e)] = "colon"
    let Et = 18432
    e[(e.doubleColon = Et)] = "doubleColon"
    let it = 19456
    e[(e.dot = it)] = "dot"
    let Xe = 20480
    e[(e.question = Xe)] = "question"
    let at = 21504
    e[(e.questionDot = at)] = "questionDot"
    let ut = 22528
    e[(e.arrow = ut)] = "arrow"
    let lt = 23552
    e[(e.template = lt)] = "template"
    let It = 24576
    e[(e.ellipsis = It)] = "ellipsis"
    let At = 25600
    e[(e.backQuote = At)] = "backQuote"
    let ct = 27136
    e[(e.dollarBraceL = ct)] = "dollarBraceL"
    let pt = 27648
    e[(e.at = pt)] = "at"
    let Ke = 29184
    e[(e.hash = Ke)] = "hash"
    let P = 29728
    e[(e.eq = P)] = "eq"
    let J = 30752
    e[(e.assign = J)] = "assign"
    let te = 32640
    e[(e.preIncDec = te)] = "preIncDec"
    let Z = 33664
    e[(e.postIncDec = Z)] = "postIncDec"
    let X = 34432
    e[(e.bang = X)] = "bang"
    let de = 35456
    e[(e.tilde = de)] = "tilde"
    let Pt = 35841
    e[(e.pipeline = Pt)] = "pipeline"
    let Gt = 36866
    e[(e.nullishCoalescing = Gt)] = "nullishCoalescing"
    let Ct = 37890
    e[(e.logicalOR = Ct)] = "logicalOR"
    let zt = 38915
    e[(e.logicalAND = zt)] = "logicalAND"
    let xn = 39940
    e[(e.bitwiseOR = xn)] = "bitwiseOR"
    let No = 40965
    e[(e.bitwiseXOR = No)] = "bitwiseXOR"
    let Do = 41990
    e[(e.bitwiseAND = Do)] = "bitwiseAND"
    let Lo = 43015
    e[(e.equality = Lo)] = "equality"
    let Mo = 44040
    e[(e.lessThan = Mo)] = "lessThan"
    let jo = 45064
    e[(e.greaterThan = jo)] = "greaterThan"
    let Fo = 46088
    e[(e.relationalOrEqual = Fo)] = "relationalOrEqual"
    let Ho = 47113
    e[(e.bitShiftL = Ho)] = "bitShiftL"
    let qo = 48137
    e[(e.bitShiftR = qo)] = "bitShiftR"
    let $o = 49802
    e[(e.plus = $o)] = "plus"
    let Uo = 50826
    e[(e.minus = Uo)] = "minus"
    let Vo = 51723
    e[(e.modulo = Vo)] = "modulo"
    let Wo = 52235
    e[(e.star = Wo)] = "star"
    let Jo = 53259
    e[(e.slash = Jo)] = "slash"
    let Go = 54348
    e[(e.exponent = Go)] = "exponent"
    let zo = 55296
    e[(e.jsxName = zo)] = "jsxName"
    let Xo = 56320
    e[(e.jsxText = Xo)] = "jsxText"
    let Ko = 57344
    e[(e.jsxEmptyText = Ko)] = "jsxEmptyText"
    let Qo = 58880
    e[(e.jsxTagStart = Qo)] = "jsxTagStart"
    let Yo = 59392
    e[(e.jsxTagEnd = Yo)] = "jsxTagEnd"
    let Zo = 60928
    e[(e.typeParameterStart = Zo)] = "typeParameterStart"
    let ei = 61440
    e[(e.nonNullAssertion = ei)] = "nonNullAssertion"
    let ti = 62480
    e[(e._break = ti)] = "_break"
    let ni = 63504
    e[(e._case = ni)] = "_case"
    let ri = 64528
    e[(e._catch = ri)] = "_catch"
    let si = 65552
    e[(e._continue = si)] = "_continue"
    let oi = 66576
    e[(e._debugger = oi)] = "_debugger"
    let ii = 67600
    e[(e._default = ii)] = "_default"
    let ai = 68624
    e[(e._do = ai)] = "_do"
    let ui = 69648
    e[(e._else = ui)] = "_else"
    let li = 70672
    e[(e._finally = li)] = "_finally"
    let ci = 71696
    e[(e._for = ci)] = "_for"
    let pi = 73232
    e[(e._function = pi)] = "_function"
    let fi = 73744
    e[(e._if = fi)] = "_if"
    let di = 74768
    e[(e._return = di)] = "_return"
    let hi = 75792
    e[(e._switch = hi)] = "_switch"
    let mi = 77456
    e[(e._throw = mi)] = "_throw"
    let yi = 77840
    e[(e._try = yi)] = "_try"
    let gi = 78864
    e[(e._var = gi)] = "_var"
    let ki = 79888
    e[(e._let = ki)] = "_let"
    let xi = 80912
    e[(e._const = xi)] = "_const"
    let bi = 81936
    e[(e._while = bi)] = "_while"
    let wi = 82960
    e[(e._with = wi)] = "_with"
    let vi = 84496
    e[(e._new = vi)] = "_new"
    let Ri = 85520
    e[(e._this = Ri)] = "_this"
    let Si = 86544
    e[(e._super = Si)] = "_super"
    let _i = 87568
    e[(e._class = _i)] = "_class"
    let Ti = 88080
    e[(e._extends = Ti)] = "_extends"
    let Ei = 89104
    e[(e._export = Ei)] = "_export"
    let Ii = 90640
    e[(e._import = Ii)] = "_import"
    let Ai = 91664
    e[(e._yield = Ai)] = "_yield"
    let Pi = 92688
    e[(e._null = Pi)] = "_null"
    let Ci = 93712
    e[(e._true = Ci)] = "_true"
    let Oi = 94736
    e[(e._false = Oi)] = "_false"
    let Bi = 95256
    e[(e._in = Bi)] = "_in"
    let Ni = 96280
    e[(e._instanceof = Ni)] = "_instanceof"
    let Di = 97936
    e[(e._typeof = Di)] = "_typeof"
    let Li = 98960
    e[(e._void = Li)] = "_void"
    let vk = 99984
    e[(e._delete = vk)] = "_delete"
    let Rk = 100880
    e[(e._async = Rk)] = "_async"
    let Sk = 101904
    e[(e._get = Sk)] = "_get"
    let _k = 102928
    e[(e._set = _k)] = "_set"
    let Tk = 103952
    e[(e._declare = Tk)] = "_declare"
    let Ek = 104976
    e[(e._readonly = Ek)] = "_readonly"
    let Ik = 106e3
    e[(e._abstract = Ik)] = "_abstract"
    let Ak = 107024
    e[(e._static = Ak)] = "_static"
    let Pk = 107536
    e[(e._public = Pk)] = "_public"
    let Ck = 108560
    e[(e._private = Ck)] = "_private"
    let Ok = 109584
    e[(e._protected = Ok)] = "_protected"
    let Bk = 110608
    e[(e._override = Bk)] = "_override"
    let Nk = 112144
    e[(e._as = Nk)] = "_as"
    let Dk = 113168
    e[(e._enum = Dk)] = "_enum"
    let Lk = 114192
    e[(e._type = Lk)] = "_type"
    let Mk = 115216
    e[(e._implements = Mk)] = "_implements"
  })(s || (s = {}))
  function Qa(e) {
    switch (e) {
      case s.num:
        return "num"
      case s.bigint:
        return "bigint"
      case s.decimal:
        return "decimal"
      case s.regexp:
        return "regexp"
      case s.string:
        return "string"
      case s.name:
        return "name"
      case s.eof:
        return "eof"
      case s.bracketL:
        return "["
      case s.bracketR:
        return "]"
      case s.braceL:
        return "{"
      case s.braceBarL:
        return "{|"
      case s.braceR:
        return "}"
      case s.braceBarR:
        return "|}"
      case s.parenL:
        return "("
      case s.parenR:
        return ")"
      case s.comma:
        return ","
      case s.semi:
        return ";"
      case s.colon:
        return ":"
      case s.doubleColon:
        return "::"
      case s.dot:
        return "."
      case s.question:
        return "?"
      case s.questionDot:
        return "?."
      case s.arrow:
        return "=>"
      case s.template:
        return "template"
      case s.ellipsis:
        return "..."
      case s.backQuote:
        return "`"
      case s.dollarBraceL:
        return "${"
      case s.at:
        return "@"
      case s.hash:
        return "#"
      case s.eq:
        return "="
      case s.assign:
        return "_="
      case s.preIncDec:
        return "++/--"
      case s.postIncDec:
        return "++/--"
      case s.bang:
        return "!"
      case s.tilde:
        return "~"
      case s.pipeline:
        return "|>"
      case s.nullishCoalescing:
        return "??"
      case s.logicalOR:
        return "||"
      case s.logicalAND:
        return "&&"
      case s.bitwiseOR:
        return "|"
      case s.bitwiseXOR:
        return "^"
      case s.bitwiseAND:
        return "&"
      case s.equality:
        return "==/!="
      case s.lessThan:
        return "<"
      case s.greaterThan:
        return ">"
      case s.relationalOrEqual:
        return "<=/>="
      case s.bitShiftL:
        return "<<"
      case s.bitShiftR:
        return ">>/>>>"
      case s.plus:
        return "+"
      case s.minus:
        return "-"
      case s.modulo:
        return "%"
      case s.star:
        return "*"
      case s.slash:
        return "/"
      case s.exponent:
        return "**"
      case s.jsxName:
        return "jsxName"
      case s.jsxText:
        return "jsxText"
      case s.jsxEmptyText:
        return "jsxEmptyText"
      case s.jsxTagStart:
        return "jsxTagStart"
      case s.jsxTagEnd:
        return "jsxTagEnd"
      case s.typeParameterStart:
        return "typeParameterStart"
      case s.nonNullAssertion:
        return "nonNullAssertion"
      case s._break:
        return "break"
      case s._case:
        return "case"
      case s._catch:
        return "catch"
      case s._continue:
        return "continue"
      case s._debugger:
        return "debugger"
      case s._default:
        return "default"
      case s._do:
        return "do"
      case s._else:
        return "else"
      case s._finally:
        return "finally"
      case s._for:
        return "for"
      case s._function:
        return "function"
      case s._if:
        return "if"
      case s._return:
        return "return"
      case s._switch:
        return "switch"
      case s._throw:
        return "throw"
      case s._try:
        return "try"
      case s._var:
        return "var"
      case s._let:
        return "let"
      case s._const:
        return "const"
      case s._while:
        return "while"
      case s._with:
        return "with"
      case s._new:
        return "new"
      case s._this:
        return "this"
      case s._super:
        return "super"
      case s._class:
        return "class"
      case s._extends:
        return "extends"
      case s._export:
        return "export"
      case s._import:
        return "import"
      case s._yield:
        return "yield"
      case s._null:
        return "null"
      case s._true:
        return "true"
      case s._false:
        return "false"
      case s._in:
        return "in"
      case s._instanceof:
        return "instanceof"
      case s._typeof:
        return "typeof"
      case s._void:
        return "void"
      case s._delete:
        return "delete"
      case s._async:
        return "async"
      case s._get:
        return "get"
      case s._set:
        return "set"
      case s._declare:
        return "declare"
      case s._readonly:
        return "readonly"
      case s._abstract:
        return "abstract"
      case s._static:
        return "static"
      case s._public:
        return "public"
      case s._private:
        return "private"
      case s._protected:
        return "protected"
      case s._override:
        return "override"
      case s._as:
        return "as"
      case s._enum:
        return "enum"
      case s._type:
        return "type"
      case s._implements:
        return "implements"
      default:
        return ""
    }
  }
  class Be {
    constructor(e, t, n) {
      ;((this.startTokenIndex = e), (this.endTokenIndex = t), (this.isFunctionScope = n))
    }
  }
  class Hm {
    constructor(e, t, n, r, o, i, a, l, c, p, f, h, y) {
      ;((this.potentialArrowAt = e),
        (this.noAnonFunctionType = t),
        (this.inDisallowConditionalTypesContext = n),
        (this.tokensLength = r),
        (this.scopesLength = o),
        (this.pos = i),
        (this.type = a),
        (this.contextualKeyword = l),
        (this.start = c),
        (this.end = p),
        (this.isType = f),
        (this.scopeDepth = h),
        (this.error = y))
    }
  }
  class ge {
    constructor() {
      ;(ge.prototype.__init.call(this),
        ge.prototype.__init2.call(this),
        ge.prototype.__init3.call(this),
        ge.prototype.__init4.call(this),
        ge.prototype.__init5.call(this),
        ge.prototype.__init6.call(this),
        ge.prototype.__init7.call(this),
        ge.prototype.__init8.call(this),
        ge.prototype.__init9.call(this),
        ge.prototype.__init10.call(this),
        ge.prototype.__init11.call(this),
        ge.prototype.__init12.call(this),
        ge.prototype.__init13.call(this))
    }
    __init() {
      this.potentialArrowAt = -1
    }
    __init2() {
      this.noAnonFunctionType = !1
    }
    __init3() {
      this.inDisallowConditionalTypesContext = !1
    }
    __init4() {
      this.tokens = []
    }
    __init5() {
      this.scopes = []
    }
    __init6() {
      this.pos = 0
    }
    __init7() {
      this.type = s.eof
    }
    __init8() {
      this.contextualKeyword = m.NONE
    }
    __init9() {
      this.start = 0
    }
    __init10() {
      this.end = 0
    }
    __init11() {
      this.isType = !1
    }
    __init12() {
      this.scopeDepth = 0
    }
    __init13() {
      this.error = null
    }
    snapshot() {
      return new Hm(
        this.potentialArrowAt,
        this.noAnonFunctionType,
        this.inDisallowConditionalTypesContext,
        this.tokens.length,
        this.scopes.length,
        this.pos,
        this.type,
        this.contextualKeyword,
        this.start,
        this.end,
        this.isType,
        this.scopeDepth,
        this.error,
      )
    }
    restoreFromSnapshot(e) {
      ;((this.potentialArrowAt = e.potentialArrowAt),
        (this.noAnonFunctionType = e.noAnonFunctionType),
        (this.inDisallowConditionalTypesContext = e.inDisallowConditionalTypesContext),
        (this.tokens.length = e.tokensLength),
        (this.scopes.length = e.scopesLength),
        (this.pos = e.pos),
        (this.type = e.type),
        (this.contextualKeyword = e.contextualKeyword),
        (this.start = e.start),
        (this.end = e.end),
        (this.isType = e.isType),
        (this.scopeDepth = e.scopeDepth),
        (this.error = e.error))
    }
  }
  var k
  ;(function (e) {
    e[(e.backSpace = 8)] = "backSpace"
    let n = 10
    e[(e.lineFeed = n)] = "lineFeed"
    let r = 9
    e[(e.tab = r)] = "tab"
    let o = 13
    e[(e.carriageReturn = o)] = "carriageReturn"
    let i = 14
    e[(e.shiftOut = i)] = "shiftOut"
    let a = 32
    e[(e.space = a)] = "space"
    let l = 33
    e[(e.exclamationMark = l)] = "exclamationMark"
    let c = 34
    e[(e.quotationMark = c)] = "quotationMark"
    let p = 35
    e[(e.numberSign = p)] = "numberSign"
    let f = 36
    e[(e.dollarSign = f)] = "dollarSign"
    let h = 37
    e[(e.percentSign = h)] = "percentSign"
    let y = 38
    e[(e.ampersand = y)] = "ampersand"
    let g = 39
    e[(e.apostrophe = g)] = "apostrophe"
    let x = 40
    e[(e.leftParenthesis = x)] = "leftParenthesis"
    let w = 41
    e[(e.rightParenthesis = w)] = "rightParenthesis"
    let R = 42
    e[(e.asterisk = R)] = "asterisk"
    let T = 43
    e[(e.plusSign = T)] = "plusSign"
    let I = 44
    e[(e.comma = I)] = "comma"
    let H = 45
    e[(e.dash = H)] = "dash"
    let W = 46
    e[(e.dot = W)] = "dot"
    let q = 47
    e[(e.slash = q)] = "slash"
    let ee = 48
    e[(e.digit0 = ee)] = "digit0"
    let K = 49
    e[(e.digit1 = K)] = "digit1"
    let ie = 50
    e[(e.digit2 = ie)] = "digit2"
    let _e = 51
    e[(e.digit3 = _e)] = "digit3"
    let Et = 52
    e[(e.digit4 = Et)] = "digit4"
    let it = 53
    e[(e.digit5 = it)] = "digit5"
    let Xe = 54
    e[(e.digit6 = Xe)] = "digit6"
    let at = 55
    e[(e.digit7 = at)] = "digit7"
    let ut = 56
    e[(e.digit8 = ut)] = "digit8"
    let lt = 57
    e[(e.digit9 = lt)] = "digit9"
    let It = 58
    e[(e.colon = It)] = "colon"
    let At = 59
    e[(e.semicolon = At)] = "semicolon"
    let ct = 60
    e[(e.lessThan = ct)] = "lessThan"
    let pt = 61
    e[(e.equalsTo = pt)] = "equalsTo"
    let Ke = 62
    e[(e.greaterThan = Ke)] = "greaterThan"
    let P = 63
    e[(e.questionMark = P)] = "questionMark"
    let J = 64
    e[(e.atSign = J)] = "atSign"
    let te = 65
    e[(e.uppercaseA = te)] = "uppercaseA"
    let Z = 66
    e[(e.uppercaseB = Z)] = "uppercaseB"
    let X = 67
    e[(e.uppercaseC = X)] = "uppercaseC"
    let de = 68
    e[(e.uppercaseD = de)] = "uppercaseD"
    let Pt = 69
    e[(e.uppercaseE = Pt)] = "uppercaseE"
    let Gt = 70
    e[(e.uppercaseF = Gt)] = "uppercaseF"
    let Ct = 71
    e[(e.uppercaseG = Ct)] = "uppercaseG"
    let zt = 72
    e[(e.uppercaseH = zt)] = "uppercaseH"
    let xn = 73
    e[(e.uppercaseI = xn)] = "uppercaseI"
    let No = 74
    e[(e.uppercaseJ = No)] = "uppercaseJ"
    let Do = 75
    e[(e.uppercaseK = Do)] = "uppercaseK"
    let Lo = 76
    e[(e.uppercaseL = Lo)] = "uppercaseL"
    let Mo = 77
    e[(e.uppercaseM = Mo)] = "uppercaseM"
    let jo = 78
    e[(e.uppercaseN = jo)] = "uppercaseN"
    let Fo = 79
    e[(e.uppercaseO = Fo)] = "uppercaseO"
    let Ho = 80
    e[(e.uppercaseP = Ho)] = "uppercaseP"
    let qo = 81
    e[(e.uppercaseQ = qo)] = "uppercaseQ"
    let $o = 82
    e[(e.uppercaseR = $o)] = "uppercaseR"
    let Uo = 83
    e[(e.uppercaseS = Uo)] = "uppercaseS"
    let Vo = 84
    e[(e.uppercaseT = Vo)] = "uppercaseT"
    let Wo = 85
    e[(e.uppercaseU = Wo)] = "uppercaseU"
    let Jo = 86
    e[(e.uppercaseV = Jo)] = "uppercaseV"
    let Go = 87
    e[(e.uppercaseW = Go)] = "uppercaseW"
    let zo = 88
    e[(e.uppercaseX = zo)] = "uppercaseX"
    let Xo = 89
    e[(e.uppercaseY = Xo)] = "uppercaseY"
    let Ko = 90
    e[(e.uppercaseZ = Ko)] = "uppercaseZ"
    let Qo = 91
    e[(e.leftSquareBracket = Qo)] = "leftSquareBracket"
    let Yo = 92
    e[(e.backslash = Yo)] = "backslash"
    let Zo = 93
    e[(e.rightSquareBracket = Zo)] = "rightSquareBracket"
    let ei = 94
    e[(e.caret = ei)] = "caret"
    let ti = 95
    e[(e.underscore = ti)] = "underscore"
    let ni = 96
    e[(e.graveAccent = ni)] = "graveAccent"
    let ri = 97
    e[(e.lowercaseA = ri)] = "lowercaseA"
    let si = 98
    e[(e.lowercaseB = si)] = "lowercaseB"
    let oi = 99
    e[(e.lowercaseC = oi)] = "lowercaseC"
    let ii = 100
    e[(e.lowercaseD = ii)] = "lowercaseD"
    let ai = 101
    e[(e.lowercaseE = ai)] = "lowercaseE"
    let ui = 102
    e[(e.lowercaseF = ui)] = "lowercaseF"
    let li = 103
    e[(e.lowercaseG = li)] = "lowercaseG"
    let ci = 104
    e[(e.lowercaseH = ci)] = "lowercaseH"
    let pi = 105
    e[(e.lowercaseI = pi)] = "lowercaseI"
    let fi = 106
    e[(e.lowercaseJ = fi)] = "lowercaseJ"
    let di = 107
    e[(e.lowercaseK = di)] = "lowercaseK"
    let hi = 108
    e[(e.lowercaseL = hi)] = "lowercaseL"
    let mi = 109
    e[(e.lowercaseM = mi)] = "lowercaseM"
    let yi = 110
    e[(e.lowercaseN = yi)] = "lowercaseN"
    let gi = 111
    e[(e.lowercaseO = gi)] = "lowercaseO"
    let ki = 112
    e[(e.lowercaseP = ki)] = "lowercaseP"
    let xi = 113
    e[(e.lowercaseQ = xi)] = "lowercaseQ"
    let bi = 114
    e[(e.lowercaseR = bi)] = "lowercaseR"
    let wi = 115
    e[(e.lowercaseS = wi)] = "lowercaseS"
    let vi = 116
    e[(e.lowercaseT = vi)] = "lowercaseT"
    let Ri = 117
    e[(e.lowercaseU = Ri)] = "lowercaseU"
    let Si = 118
    e[(e.lowercaseV = Si)] = "lowercaseV"
    let _i = 119
    e[(e.lowercaseW = _i)] = "lowercaseW"
    let Ti = 120
    e[(e.lowercaseX = Ti)] = "lowercaseX"
    let Ei = 121
    e[(e.lowercaseY = Ei)] = "lowercaseY"
    let Ii = 122
    e[(e.lowercaseZ = Ii)] = "lowercaseZ"
    let Ai = 123
    e[(e.leftCurlyBrace = Ai)] = "leftCurlyBrace"
    let Pi = 124
    e[(e.verticalBar = Pi)] = "verticalBar"
    let Ci = 125
    e[(e.rightCurlyBrace = Ci)] = "rightCurlyBrace"
    let Oi = 126
    e[(e.tilde = Oi)] = "tilde"
    let Bi = 160
    e[(e.nonBreakingSpace = Bi)] = "nonBreakingSpace"
    let Ni = 5760
    e[(e.oghamSpaceMark = Ni)] = "oghamSpaceMark"
    let Di = 8232
    e[(e.lineSeparator = Di)] = "lineSeparator"
    let Li = 8233
    e[(e.paragraphSeparator = Li)] = "paragraphSeparator"
  })(k || (k = {}))
  var Bn, V, G, u, E, qm
  function fn() {
    return qm++
  }
  function $m(e) {
    if ("pos" in e) {
      let t = Bw(e.pos)
      ;((e.message += ` (${t.line}:${t.column})`), (e.loc = t))
    }
    return e
  }
  class Um {
    constructor(e, t) {
      ;((this.line = e), (this.column = t))
    }
  }
  function Bw(e) {
    let t = 1,
      n = 1
    for (let r = 0; r < e; r++)
      if (E.charCodeAt(r) === k.lineFeed) (t++, (n = 1))
      else n++
    return new Um(t, n)
  }
  function Vm(e, t, n, r) {
    ;((E = e), (u = new ge()), (qm = 1), (Bn = t), (V = n), (G = r))
  }
  function C(e) {
    return u.contextualKeyword === e
  }
  function Nn(e) {
    let t = gt()
    return t.type === s.name && t.contextualKeyword === e
  }
  function le(e) {
    return u.contextualKeyword === e && v(s.name)
  }
  function oe(e) {
    if (!le(e)) D()
  }
  function ke() {
    return d(s.eof) || d(s.braceR) || ye()
  }
  function ye() {
    let e = u.tokens[u.tokens.length - 1],
      t = e ? e.end : 0
    for (let n = t; n < u.start; n++) {
      let r = E.charCodeAt(n)
      if (r === k.lineFeed || r === k.carriageReturn || r === 8232 || r === 8233) return !0
    }
    return !1
  }
  function Vs() {
    let e = Er()
    for (let t = u.end; t < e; t++) {
      let n = E.charCodeAt(t)
      if (n === k.lineFeed || n === k.carriageReturn || n === 8232 || n === 8233) return !0
    }
    return !1
  }
  function $e() {
    return v(s.semi) || ke()
  }
  function ne() {
    if (!$e()) D('Unexpected token, expected ";"')
  }
  function S(e) {
    if (!v(e)) D(`Unexpected token, expected "${Qa(e)}"`)
  }
  function D(e = "Unexpected token", t = u.start) {
    if (u.error) return
    let n = SyntaxError(e)
    ;((n.pos = t), (u.error = n), (u.pos = E.length), L(s.eof))
  }
  var Ya = [
      9,
      11,
      12,
      k.space,
      k.nonBreakingSpace,
      k.oghamSpaceMark,
      8192,
      8193,
      8194,
      8195,
      8196,
      8197,
      8198,
      8199,
      8200,
      8201,
      8202,
      8239,
      8287,
      12288,
      65279,
    ],
    Za = /(?:\s|\/\/.*|\/\*[^]*?\*\/)*/g,
    eu = new Uint8Array(65536)
  for (let e of Ya) eu[e] = 1
  function Nw(e) {
    if (e < 48) return e === 36
    if (e < 58) return !0
    if (e < 65) return !1
    if (e < 91) return !0
    if (e < 97) return e === 95
    if (e < 123) return !0
    if (e < 128) return !1
    throw Error("Should not be called with non-ASCII char code.")
  }
  var Re = new Uint8Array(65536)
  for (let e = 0; e < 128; e++) Re[e] = Nw(e) ? 1 : 0
  for (let e = 128; e < 65536; e++) Re[e] = 1
  for (let e of Ya) Re[e] = 0
  Re[8232] = 0
  Re[8233] = 0
  var kt = Re.slice()
  for (let e = k.digit0; e <= k.digit9; e++) kt[e] = 0
  var tu = new Int32Array([
    -1,
    27,
    783,
    918,
    1755,
    2376,
    2862,
    3483,
    -1,
    3699,
    -1,
    4617,
    4752,
    4833,
    5130,
    5508,
    5940,
    -1,
    6480,
    6939,
    7749,
    8181,
    8451,
    8613,
    -1,
    8829,
    -1,
    -1,
    -1,
    54,
    243,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    432,
    -1,
    -1,
    -1,
    675,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    81,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    108,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    135,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    162,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    189,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    216,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    m._abstract << 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    270,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    297,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    324,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    351,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    378,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    405,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    m._accessor << 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    m._as << 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    459,
    -1,
    -1,
    -1,
    -1,
    -1,
    594,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    486,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    513,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    540,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    m._assert << 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    567,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    m._asserts << 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    621,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    648,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    m._async << 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    702,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    729,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    756,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    m._await << 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    810,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    837,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    864,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    891,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    (s._break << 1) + 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    945,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    1107,
    -1,
    -1,
    -1,
    1242,
    -1,
    -1,
    1350,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    972,
    1026,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    999,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    (s._case << 1) + 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    1053,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    1080,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    (s._catch << 1) + 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    1134,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    1161,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    1188,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    1215,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    m._checks << 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    1269,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    1296,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    1323,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    (s._class << 1) + 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    1377,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    1404,
    1620,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    1431,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    (s._const << 1) + 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    1458,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    1485,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    1512,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    1539,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    1566,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    1593,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    m._constructor << 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    1647,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    1674,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    1701,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    1728,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    (s._continue << 1) + 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    1782,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    2349,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    1809,
    1971,
    -1,
    -1,
    2106,
    -1,
    -1,
    -1,
    -1,
    -1,
    2241,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    1836,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    1863,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    1890,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    1917,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    1944,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    (s._debugger << 1) + 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    1998,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    2025,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    2052,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    2079,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    m._declare << 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    2133,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    2160,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    2187,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    2214,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    (s._default << 1) + 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    2268,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    2295,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    2322,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    (s._delete << 1) + 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    (s._do << 1) + 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    2403,
    -1,
    2484,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    2565,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    2430,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    2457,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    (s._else << 1) + 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    2511,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    2538,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    m._enum << 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    2592,
    -1,
    -1,
    -1,
    2727,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    2619,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    2646,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    2673,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    (s._export << 1) + 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    2700,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    m._exports << 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    2754,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    2781,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    2808,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    2835,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    (s._extends << 1) + 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    2889,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    2997,
    -1,
    -1,
    -1,
    -1,
    -1,
    3159,
    -1,
    -1,
    3213,
    -1,
    -1,
    3294,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    2916,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    2943,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    2970,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    (s._false << 1) + 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    3024,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    3051,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    3078,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    3105,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    3132,
    -1,
    (s._finally << 1) + 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    3186,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    (s._for << 1) + 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    3240,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    3267,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    m._from << 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    3321,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    3348,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    3375,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    3402,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    3429,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    3456,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    (s._function << 1) + 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    3510,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    3564,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    3537,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    m._get << 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    3591,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    3618,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    3645,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    3672,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    m._global << 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    3726,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    3753,
    4077,
    -1,
    -1,
    -1,
    -1,
    4590,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    (s._if << 1) + 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    3780,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    3807,
    -1,
    -1,
    3996,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    3834,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    3861,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    3888,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    3915,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    3942,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    3969,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    m._implements << 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    4023,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    4050,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    (s._import << 1) + 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    (s._in << 1) + 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    4104,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    4185,
    4401,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    4131,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    4158,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    m._infer << 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    4212,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    4239,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    4266,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    4293,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    4320,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    4347,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    4374,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    (s._instanceof << 1) + 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    4428,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    4455,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    4482,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    4509,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    4536,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    4563,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    m._interface << 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    m._is << 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    4644,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    4671,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    4698,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    4725,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    m._keyof << 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    4779,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    4806,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    (s._let << 1) + 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    4860,
    -1,
    -1,
    -1,
    -1,
    -1,
    4995,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    4887,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    4914,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    4941,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    4968,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    m._mixins << 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    5022,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    5049,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    5076,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    5103,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    m._module << 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    5157,
    -1,
    -1,
    -1,
    5373,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    5427,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    5184,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    5211,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    5238,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    5265,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    5292,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    5319,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    5346,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    m._namespace << 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    5400,
    -1,
    -1,
    -1,
    (s._new << 1) + 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    5454,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    5481,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    (s._null << 1) + 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    5535,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    5562,
    -1,
    -1,
    -1,
    -1,
    5697,
    5751,
    -1,
    -1,
    -1,
    -1,
    m._of << 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    5589,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    5616,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    5643,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    5670,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    m._opaque << 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    5724,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    m._out << 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    5778,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    5805,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    5832,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    5859,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    5886,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    5913,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    m._override << 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    5967,
    -1,
    -1,
    6345,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    5994,
    -1,
    -1,
    -1,
    -1,
    -1,
    6129,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    6021,
    -1,
    -1,
    -1,
    -1,
    -1,
    6048,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    6075,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    6102,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    m._private << 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    6156,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    6183,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    6318,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    6210,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    6237,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    6264,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    6291,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    m._protected << 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    m._proto << 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    6372,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    6399,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    6426,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    6453,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    m._public << 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    6507,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    6534,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    6696,
    -1,
    -1,
    6831,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    6561,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    6588,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    6615,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    6642,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    6669,
    -1,
    m._readonly << 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    6723,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    6750,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    6777,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    6804,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    m._require << 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    6858,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    6885,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    6912,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    (s._return << 1) + 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    6966,
    -1,
    -1,
    -1,
    7182,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    7236,
    7371,
    -1,
    7479,
    -1,
    7614,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    6993,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    7020,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    7047,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    7074,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    7101,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    7128,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    7155,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    m._satisfies << 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    7209,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    m._set << 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    7263,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    7290,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    7317,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    7344,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    m._static << 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    7398,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    7425,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    7452,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    (s._super << 1) + 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    7506,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    7533,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    7560,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    7587,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    (s._switch << 1) + 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    7641,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    7668,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    7695,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    7722,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    m._symbol << 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    7776,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    7938,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    8046,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    7803,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    7857,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    7830,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    (s._this << 1) + 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    7884,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    7911,
    -1,
    -1,
    -1,
    (s._throw << 1) + 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    7965,
    -1,
    -1,
    -1,
    8019,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    7992,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    (s._true << 1) + 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    (s._try << 1) + 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    8073,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    8100,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    m._type << 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    8127,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    8154,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    (s._typeof << 1) + 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    8208,
    -1,
    -1,
    -1,
    -1,
    8343,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    8235,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    8262,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    8289,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    8316,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    m._unique << 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    8370,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    8397,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    8424,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    m._using << 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    8478,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    8532,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    8505,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    (s._var << 1) + 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    8559,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    8586,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    (s._void << 1) + 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    8640,
    8748,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    8667,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    8694,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    8721,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    (s._while << 1) + 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    8775,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    8802,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    (s._with << 1) + 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    8856,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    8883,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    8910,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    8937,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    (s._yield << 1) + 1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
    -1,
  ])
  function nu() {
    let e = 0,
      t = 0,
      n = u.pos
    while (n < E.length) {
      if (((t = E.charCodeAt(n)), t < k.lowercaseA || t > k.lowercaseZ)) break
      let o = tu[e + (t - k.lowercaseA) + 1]
      if (o === -1) break
      else ((e = o), n++)
    }
    let r = tu[e]
    if (r > -1 && !Re[t]) {
      if (((u.pos = n), r & 1)) L(r >>> 1)
      else L(s.name, r >>> 1)
      return
    }
    while (n < E.length) {
      let o = E.charCodeAt(n)
      if (Re[o]) n++
      else if (o === k.backslash) {
        if (((n += 2), E.charCodeAt(n) === k.leftCurlyBrace)) {
          while (n < E.length && E.charCodeAt(n) !== k.rightCurlyBrace) n++
          n++
        }
      } else if (o === k.atSign && E.charCodeAt(n + 1) === k.atSign) n += 2
      else break
    }
    ;((u.pos = n), L(s.name))
  }
  var O
  ;(function (e) {
    e[(e.Access = 0)] = "Access"
    let n = 1
    e[(e.ExportAccess = n)] = "ExportAccess"
    let r = n + 1
    e[(e.TopLevelDeclaration = r)] = "TopLevelDeclaration"
    let o = r + 1
    e[(e.FunctionScopedDeclaration = o)] = "FunctionScopedDeclaration"
    let i = o + 1
    e[(e.BlockScopedDeclaration = i)] = "BlockScopedDeclaration"
    let a = i + 1
    e[(e.ObjectShorthandTopLevelDeclaration = a)] = "ObjectShorthandTopLevelDeclaration"
    let l = a + 1
    e[(e.ObjectShorthandFunctionScopedDeclaration = l)] = "ObjectShorthandFunctionScopedDeclaration"
    let c = l + 1
    e[(e.ObjectShorthandBlockScopedDeclaration = c)] = "ObjectShorthandBlockScopedDeclaration"
    let p = c + 1
    e[(e.ObjectShorthand = p)] = "ObjectShorthand"
    let f = p + 1
    e[(e.ImportDeclaration = f)] = "ImportDeclaration"
    let h = f + 1
    e[(e.ObjectKey = h)] = "ObjectKey"
    let y = h + 1
    e[(e.ImportAccess = y)] = "ImportAccess"
  })(O || (O = {}))
  var Ne
  ;(function (e) {
    e[(e.NoChildren = 0)] = "NoChildren"
    let n = 1
    e[(e.OneChild = n)] = "OneChild"
    let r = n + 1
    e[(e.StaticChildren = r)] = "StaticChildren"
    let o = r + 1
    e[(e.KeyAfterPropSpread = o)] = "KeyAfterPropSpread"
  })(Ne || (Ne = {}))
  function Ws(e) {
    let t = e.identifierRole
    return (
      t === O.TopLevelDeclaration ||
      t === O.FunctionScopedDeclaration ||
      t === O.BlockScopedDeclaration ||
      t === O.ObjectShorthandTopLevelDeclaration ||
      t === O.ObjectShorthandFunctionScopedDeclaration ||
      t === O.ObjectShorthandBlockScopedDeclaration
    )
  }
  function Wm(e) {
    let t = e.identifierRole
    return (
      t === O.FunctionScopedDeclaration ||
      t === O.BlockScopedDeclaration ||
      t === O.ObjectShorthandFunctionScopedDeclaration ||
      t === O.ObjectShorthandBlockScopedDeclaration
    )
  }
  function Js(e) {
    let t = e.identifierRole
    return (
      t === O.TopLevelDeclaration ||
      t === O.ObjectShorthandTopLevelDeclaration ||
      t === O.ImportDeclaration
    )
  }
  function Jm(e) {
    let t = e.identifierRole
    return (
      t === O.TopLevelDeclaration ||
      t === O.BlockScopedDeclaration ||
      t === O.ObjectShorthandTopLevelDeclaration ||
      t === O.ObjectShorthandBlockScopedDeclaration
    )
  }
  function Gm(e) {
    let t = e.identifierRole
    return t === O.FunctionScopedDeclaration || t === O.ObjectShorthandFunctionScopedDeclaration
  }
  function zm(e) {
    return (
      e.identifierRole === O.ObjectShorthandTopLevelDeclaration ||
      e.identifierRole === O.ObjectShorthandBlockScopedDeclaration ||
      e.identifierRole === O.ObjectShorthandFunctionScopedDeclaration
    )
  }
  class Dn {
    constructor() {
      ;((this.type = u.type),
        (this.contextualKeyword = u.contextualKeyword),
        (this.start = u.start),
        (this.end = u.end),
        (this.scopeDepth = u.scopeDepth),
        (this.isType = u.isType),
        (this.identifierRole = null),
        (this.jsxRole = null),
        (this.shadowsGlobal = !1),
        (this.isAsyncOperation = !1),
        (this.contextId = null),
        (this.rhsEndIndex = null),
        (this.isExpression = !1),
        (this.numNullishCoalesceStarts = 0),
        (this.numNullishCoalesceEnds = 0),
        (this.isOptionalChainStart = !1),
        (this.isOptionalChainEnd = !1),
        (this.subscriptStartIndex = null),
        (this.nullishStartIndex = null))
    }
  }
  function _() {
    ;(u.tokens.push(new Dn()), iu())
  }
  function tt() {
    ;(u.tokens.push(new Dn()), (u.start = u.pos), Xw())
  }
  function Xm() {
    if (u.type === s.assign) --u.pos
    Jw()
  }
  function F(e) {
    for (let n = u.tokens.length - e; n < u.tokens.length; n++) u.tokens[n].isType = !0
    let t = u.isType
    return ((u.isType = !0), t)
  }
  function M(e) {
    u.isType = e
  }
  function v(e) {
    if (d(e)) return (_(), !0)
    else return !1
  }
  function Gs(e) {
    let t = u.isType
    ;((u.isType = !0), v(e), (u.isType = t))
  }
  function d(e) {
    return u.type === e
  }
  function re() {
    let e = u.snapshot()
    _()
    let t = u.type
    return (u.restoreFromSnapshot(e), t)
  }
  class Km {
    constructor(e, t) {
      ;((this.type = e), (this.contextualKeyword = t))
    }
  }
  function gt() {
    let e = u.snapshot()
    _()
    let t = u.type,
      n = u.contextualKeyword
    return (u.restoreFromSnapshot(e), new Km(t, n))
  }
  function Er() {
    return su(u.pos)
  }
  function su(e) {
    Za.lastIndex = e
    let t = Za.exec(E)
    return e + t[0].length
  }
  function ou() {
    return E.charCodeAt(Er())
  }
  function iu() {
    if ((uu(), (u.start = u.pos), u.pos >= E.length)) {
      let e = u.tokens
      if (e.length >= 2 && e[e.length - 1].start >= E.length && e[e.length - 2].start >= E.length)
        D("Unexpectedly reached the end of input.")
      L(s.eof)
      return
    }
    Dw(E.charCodeAt(u.pos))
  }
  function Dw(e) {
    if (kt[e] || e === k.backslash || (e === k.atSign && E.charCodeAt(u.pos + 1) === k.atSign)) nu()
    else lu(e)
  }
  function Lw() {
    while (E.charCodeAt(u.pos) !== k.asterisk || E.charCodeAt(u.pos + 1) !== k.slash)
      if ((u.pos++, u.pos > E.length)) {
        D("Unterminated comment", u.pos - 2)
        return
      }
    u.pos += 2
  }
  function au(e) {
    let t = E.charCodeAt((u.pos += e))
    if (u.pos < E.length)
      while (
        t !== k.lineFeed &&
        t !== k.carriageReturn &&
        t !== k.lineSeparator &&
        t !== k.paragraphSeparator &&
        ++u.pos < E.length
      )
        t = E.charCodeAt(u.pos)
  }
  function uu() {
    while (u.pos < E.length) {
      let e = E.charCodeAt(u.pos)
      switch (e) {
        case k.carriageReturn:
          if (E.charCodeAt(u.pos + 1) === k.lineFeed) ++u.pos
        case k.lineFeed:
        case k.lineSeparator:
        case k.paragraphSeparator:
          ++u.pos
          break
        case k.slash:
          switch (E.charCodeAt(u.pos + 1)) {
            case k.asterisk:
              ;((u.pos += 2), Lw())
              break
            case k.slash:
              au(2)
              break
            default:
              return
          }
          break
        default:
          if (eu[e]) ++u.pos
          else return
      }
    }
  }
  function L(e, t = m.NONE) {
    ;((u.end = u.pos), (u.type = e), (u.contextualKeyword = t))
  }
  function Mw() {
    let e = E.charCodeAt(u.pos + 1)
    if (e >= k.digit0 && e <= k.digit9) {
      Ym(!0)
      return
    }
    if (e === k.dot && E.charCodeAt(u.pos + 2) === k.dot) ((u.pos += 3), L(s.ellipsis))
    else (++u.pos, L(s.dot))
  }
  function jw() {
    if (E.charCodeAt(u.pos + 1) === k.equalsTo) Q(s.assign, 2)
    else Q(s.slash, 1)
  }
  function Fw(e) {
    let t = e === k.asterisk ? s.star : s.modulo,
      n = 1,
      r = E.charCodeAt(u.pos + 1)
    if (e === k.asterisk && r === k.asterisk) (n++, (r = E.charCodeAt(u.pos + 2)), (t = s.exponent))
    if (r === k.equalsTo && E.charCodeAt(u.pos + 2) !== k.greaterThan) (n++, (t = s.assign))
    Q(t, n)
  }
  function Hw(e) {
    let t = E.charCodeAt(u.pos + 1)
    if (t === e) {
      if (E.charCodeAt(u.pos + 2) === k.equalsTo) Q(s.assign, 3)
      else Q(e === k.verticalBar ? s.logicalOR : s.logicalAND, 2)
      return
    }
    if (e === k.verticalBar) {
      if (t === k.greaterThan) {
        Q(s.pipeline, 2)
        return
      } else if (t === k.rightCurlyBrace && G) {
        Q(s.braceBarR, 2)
        return
      }
    }
    if (t === k.equalsTo) {
      Q(s.assign, 2)
      return
    }
    Q(e === k.verticalBar ? s.bitwiseOR : s.bitwiseAND, 1)
  }
  function qw() {
    if (E.charCodeAt(u.pos + 1) === k.equalsTo) Q(s.assign, 2)
    else Q(s.bitwiseXOR, 1)
  }
  function $w(e) {
    let t = E.charCodeAt(u.pos + 1)
    if (t === e) {
      Q(s.preIncDec, 2)
      return
    }
    if (t === k.equalsTo) Q(s.assign, 2)
    else if (e === k.plusSign) Q(s.plus, 1)
    else Q(s.minus, 1)
  }
  function Uw() {
    let e = E.charCodeAt(u.pos + 1)
    if (e === k.lessThan) {
      if (E.charCodeAt(u.pos + 2) === k.equalsTo) {
        Q(s.assign, 3)
        return
      }
      if (u.isType) Q(s.lessThan, 1)
      else Q(s.bitShiftL, 2)
      return
    }
    if (e === k.equalsTo) Q(s.relationalOrEqual, 2)
    else Q(s.lessThan, 1)
  }
  function Qm() {
    if (u.isType) {
      Q(s.greaterThan, 1)
      return
    }
    let e = E.charCodeAt(u.pos + 1)
    if (e === k.greaterThan) {
      let t = E.charCodeAt(u.pos + 2) === k.greaterThan ? 3 : 2
      if (E.charCodeAt(u.pos + t) === k.equalsTo) {
        Q(s.assign, t + 1)
        return
      }
      Q(s.bitShiftR, t)
      return
    }
    if (e === k.equalsTo) Q(s.relationalOrEqual, 2)
    else Q(s.greaterThan, 1)
  }
  function zs() {
    if (u.type === s.greaterThan) ((u.pos -= 1), Qm())
  }
  function Vw(e) {
    let t = E.charCodeAt(u.pos + 1)
    if (t === k.equalsTo) {
      Q(s.equality, E.charCodeAt(u.pos + 2) === k.equalsTo ? 3 : 2)
      return
    }
    if (e === k.equalsTo && t === k.greaterThan) {
      ;((u.pos += 2), L(s.arrow))
      return
    }
    Q(e === k.equalsTo ? s.eq : s.bang, 1)
  }
  function Ww() {
    let e = E.charCodeAt(u.pos + 1),
      t = E.charCodeAt(u.pos + 2)
    if (e === k.questionMark && !(G && u.isType))
      if (t === k.equalsTo) Q(s.assign, 3)
      else Q(s.nullishCoalescing, 2)
    else if (e === k.dot && !(t >= k.digit0 && t <= k.digit9)) ((u.pos += 2), L(s.questionDot))
    else (++u.pos, L(s.question))
  }
  function lu(e) {
    switch (e) {
      case k.numberSign:
        ;(++u.pos, L(s.hash))
        return
      case k.dot:
        Mw()
        return
      case k.leftParenthesis:
        ;(++u.pos, L(s.parenL))
        return
      case k.rightParenthesis:
        ;(++u.pos, L(s.parenR))
        return
      case k.semicolon:
        ;(++u.pos, L(s.semi))
        return
      case k.comma:
        ;(++u.pos, L(s.comma))
        return
      case k.leftSquareBracket:
        ;(++u.pos, L(s.bracketL))
        return
      case k.rightSquareBracket:
        ;(++u.pos, L(s.bracketR))
        return
      case k.leftCurlyBrace:
        if (G && E.charCodeAt(u.pos + 1) === k.verticalBar) Q(s.braceBarL, 2)
        else (++u.pos, L(s.braceL))
        return
      case k.rightCurlyBrace:
        ;(++u.pos, L(s.braceR))
        return
      case k.colon:
        if (E.charCodeAt(u.pos + 1) === k.colon) Q(s.doubleColon, 2)
        else (++u.pos, L(s.colon))
        return
      case k.questionMark:
        Ww()
        return
      case k.atSign:
        ;(++u.pos, L(s.at))
        return
      case k.graveAccent:
        ;(++u.pos, L(s.backQuote))
        return
      case k.digit0: {
        let t = E.charCodeAt(u.pos + 1)
        if (
          t === k.lowercaseX ||
          t === k.uppercaseX ||
          t === k.lowercaseO ||
          t === k.uppercaseO ||
          t === k.lowercaseB ||
          t === k.uppercaseB
        ) {
          Gw()
          return
        }
      }
      case k.digit1:
      case k.digit2:
      case k.digit3:
      case k.digit4:
      case k.digit5:
      case k.digit6:
      case k.digit7:
      case k.digit8:
      case k.digit9:
        Ym(!1)
        return
      case k.quotationMark:
      case k.apostrophe:
        zw(e)
        return
      case k.slash:
        jw()
        return
      case k.percentSign:
      case k.asterisk:
        Fw(e)
        return
      case k.verticalBar:
      case k.ampersand:
        Hw(e)
        return
      case k.caret:
        qw()
        return
      case k.plusSign:
      case k.dash:
        $w(e)
        return
      case k.lessThan:
        Uw()
        return
      case k.greaterThan:
        Qm()
        return
      case k.equalsTo:
      case k.exclamationMark:
        Vw(e)
        return
      case k.tilde:
        Q(s.tilde, 1)
        return
      default:
        break
    }
    D(`Unexpected character '${String.fromCharCode(e)}'`, u.pos)
  }
  function Q(e, t) {
    ;((u.pos += t), L(e))
  }
  function Jw() {
    let e = u.pos,
      t = !1,
      n = !1
    for (;;) {
      if (u.pos >= E.length) {
        D("Unterminated regular expression", e)
        return
      }
      let r = E.charCodeAt(u.pos)
      if (t) t = !1
      else {
        if (r === k.leftSquareBracket) n = !0
        else if (r === k.rightSquareBracket && n) n = !1
        else if (r === k.slash && !n) break
        t = r === k.backslash
      }
      ++u.pos
    }
    ;(++u.pos, Kw(), L(s.regexp))
  }
  function ru() {
    while (!0) {
      let e = E.charCodeAt(u.pos)
      if ((e >= k.digit0 && e <= k.digit9) || e === k.underscore) u.pos++
      else break
    }
  }
  function Gw() {
    u.pos += 2
    while (!0) {
      let t = E.charCodeAt(u.pos)
      if (
        (t >= k.digit0 && t <= k.digit9) ||
        (t >= k.lowercaseA && t <= k.lowercaseF) ||
        (t >= k.uppercaseA && t <= k.uppercaseF) ||
        t === k.underscore
      )
        u.pos++
      else break
    }
    if (E.charCodeAt(u.pos) === k.lowercaseN) (++u.pos, L(s.bigint))
    else L(s.num)
  }
  function Ym(e) {
    let t = !1,
      n = !1
    if (!e) ru()
    let r = E.charCodeAt(u.pos)
    if (r === k.dot) (++u.pos, ru(), (r = E.charCodeAt(u.pos)))
    if (r === k.uppercaseE || r === k.lowercaseE) {
      if (((r = E.charCodeAt(++u.pos)), r === k.plusSign || r === k.dash)) ++u.pos
      ;(ru(), (r = E.charCodeAt(u.pos)))
    }
    if (r === k.lowercaseN) (++u.pos, (t = !0))
    else if (r === k.lowercaseM) (++u.pos, (n = !0))
    if (t) {
      L(s.bigint)
      return
    }
    if (n) {
      L(s.decimal)
      return
    }
    L(s.num)
  }
  function zw(e) {
    u.pos++
    for (;;) {
      if (u.pos >= E.length) {
        D("Unterminated string constant")
        return
      }
      let t = E.charCodeAt(u.pos)
      if (t === k.backslash) u.pos++
      else if (t === e) break
      u.pos++
    }
    ;(u.pos++, L(s.string))
  }
  function Xw() {
    for (;;) {
      if (u.pos >= E.length) {
        D("Unterminated template")
        return
      }
      let e = E.charCodeAt(u.pos)
      if (
        e === k.graveAccent ||
        (e === k.dollarSign && E.charCodeAt(u.pos + 1) === k.leftCurlyBrace)
      ) {
        if (u.pos === u.start && d(s.template))
          if (e === k.dollarSign) {
            ;((u.pos += 2), L(s.dollarBraceL))
            return
          } else {
            ;(++u.pos, L(s.backQuote))
            return
          }
        L(s.template)
        return
      }
      if (e === k.backslash) u.pos++
      u.pos++
    }
  }
  function Kw() {
    while (u.pos < E.length) {
      let e = E.charCodeAt(u.pos)
      if (Re[e]) u.pos++
      else if (e === k.backslash) {
        if (((u.pos += 2), E.charCodeAt(u.pos) === k.leftCurlyBrace)) {
          while (u.pos < E.length && E.charCodeAt(u.pos) !== k.rightCurlyBrace) u.pos++
          u.pos++
        }
      } else break
    }
  }
  function nt(e, t = e.currentIndex()) {
    let n = t + 1
    if (Xs(e, n)) {
      let r = e.identifierNameAtIndex(t)
      return { isType: !1, leftName: r, rightName: r, endIndex: n }
    }
    if ((n++, Xs(e, n))) return { isType: !0, leftName: null, rightName: null, endIndex: n }
    if ((n++, Xs(e, n)))
      return {
        isType: !1,
        leftName: e.identifierNameAtIndex(t),
        rightName: e.identifierNameAtIndex(t + 2),
        endIndex: n,
      }
    if ((n++, Xs(e, n))) return { isType: !0, leftName: null, rightName: null, endIndex: n }
    throw Error(`Unexpected import/export specifier at ${t}`)
  }
  function Xs(e, t) {
    let n = e.tokens[t]
    return n.type === s.braceR || n.type === s.comma
  }
  var Zm = new Map([
    ["quot", '"'],
    ["amp", "&"],
    ["apos", "'"],
    ["lt", "<"],
    ["gt", ">"],
    ["nbsp", " "],
    ["iexcl", "¡"],
    ["cent", "¢"],
    ["pound", "£"],
    ["curren", "¤"],
    ["yen", "¥"],
    ["brvbar", "¦"],
    ["sect", "§"],
    ["uml", "¨"],
    ["copy", "©"],
    ["ordf", "ª"],
    ["laquo", "«"],
    ["not", "¬"],
    ["shy", "­"],
    ["reg", "®"],
    ["macr", "¯"],
    ["deg", "°"],
    ["plusmn", "±"],
    ["sup2", "²"],
    ["sup3", "³"],
    ["acute", "´"],
    ["micro", "µ"],
    ["para", "¶"],
    ["middot", "·"],
    ["cedil", "¸"],
    ["sup1", "¹"],
    ["ordm", "º"],
    ["raquo", "»"],
    ["frac14", "¼"],
    ["frac12", "½"],
    ["frac34", "¾"],
    ["iquest", "¿"],
    ["Agrave", "À"],
    ["Aacute", "Á"],
    ["Acirc", "Â"],
    ["Atilde", "Ã"],
    ["Auml", "Ä"],
    ["Aring", "Å"],
    ["AElig", "Æ"],
    ["Ccedil", "Ç"],
    ["Egrave", "È"],
    ["Eacute", "É"],
    ["Ecirc", "Ê"],
    ["Euml", "Ë"],
    ["Igrave", "Ì"],
    ["Iacute", "Í"],
    ["Icirc", "Î"],
    ["Iuml", "Ï"],
    ["ETH", "Ð"],
    ["Ntilde", "Ñ"],
    ["Ograve", "Ò"],
    ["Oacute", "Ó"],
    ["Ocirc", "Ô"],
    ["Otilde", "Õ"],
    ["Ouml", "Ö"],
    ["times", "×"],
    ["Oslash", "Ø"],
    ["Ugrave", "Ù"],
    ["Uacute", "Ú"],
    ["Ucirc", "Û"],
    ["Uuml", "Ü"],
    ["Yacute", "Ý"],
    ["THORN", "Þ"],
    ["szlig", "ß"],
    ["agrave", "à"],
    ["aacute", "á"],
    ["acirc", "â"],
    ["atilde", "ã"],
    ["auml", "ä"],
    ["aring", "å"],
    ["aelig", "æ"],
    ["ccedil", "ç"],
    ["egrave", "è"],
    ["eacute", "é"],
    ["ecirc", "ê"],
    ["euml", "ë"],
    ["igrave", "ì"],
    ["iacute", "í"],
    ["icirc", "î"],
    ["iuml", "ï"],
    ["eth", "ð"],
    ["ntilde", "ñ"],
    ["ograve", "ò"],
    ["oacute", "ó"],
    ["ocirc", "ô"],
    ["otilde", "õ"],
    ["ouml", "ö"],
    ["divide", "÷"],
    ["oslash", "ø"],
    ["ugrave", "ù"],
    ["uacute", "ú"],
    ["ucirc", "û"],
    ["uuml", "ü"],
    ["yacute", "ý"],
    ["thorn", "þ"],
    ["yuml", "ÿ"],
    ["OElig", "Œ"],
    ["oelig", "œ"],
    ["Scaron", "Š"],
    ["scaron", "š"],
    ["Yuml", "Ÿ"],
    ["fnof", "ƒ"],
    ["circ", "ˆ"],
    ["tilde", "˜"],
    ["Alpha", "Α"],
    ["Beta", "Β"],
    ["Gamma", "Γ"],
    ["Delta", "Δ"],
    ["Epsilon", "Ε"],
    ["Zeta", "Ζ"],
    ["Eta", "Η"],
    ["Theta", "Θ"],
    ["Iota", "Ι"],
    ["Kappa", "Κ"],
    ["Lambda", "Λ"],
    ["Mu", "Μ"],
    ["Nu", "Ν"],
    ["Xi", "Ξ"],
    ["Omicron", "Ο"],
    ["Pi", "Π"],
    ["Rho", "Ρ"],
    ["Sigma", "Σ"],
    ["Tau", "Τ"],
    ["Upsilon", "Υ"],
    ["Phi", "Φ"],
    ["Chi", "Χ"],
    ["Psi", "Ψ"],
    ["Omega", "Ω"],
    ["alpha", "α"],
    ["beta", "β"],
    ["gamma", "γ"],
    ["delta", "δ"],
    ["epsilon", "ε"],
    ["zeta", "ζ"],
    ["eta", "η"],
    ["theta", "θ"],
    ["iota", "ι"],
    ["kappa", "κ"],
    ["lambda", "λ"],
    ["mu", "μ"],
    ["nu", "ν"],
    ["xi", "ξ"],
    ["omicron", "ο"],
    ["pi", "π"],
    ["rho", "ρ"],
    ["sigmaf", "ς"],
    ["sigma", "σ"],
    ["tau", "τ"],
    ["upsilon", "υ"],
    ["phi", "φ"],
    ["chi", "χ"],
    ["psi", "ψ"],
    ["omega", "ω"],
    ["thetasym", "ϑ"],
    ["upsih", "ϒ"],
    ["piv", "ϖ"],
    ["ensp", " "],
    ["emsp", " "],
    ["thinsp", " "],
    ["zwnj", "‌"],
    ["zwj", "‍"],
    ["lrm", "‎"],
    ["rlm", "‏"],
    ["ndash", "–"],
    ["mdash", "—"],
    ["lsquo", "‘"],
    ["rsquo", "’"],
    ["sbquo", "‚"],
    ["ldquo", "“"],
    ["rdquo", "”"],
    ["bdquo", "„"],
    ["dagger", "†"],
    ["Dagger", "‡"],
    ["bull", "•"],
    ["hellip", "…"],
    ["permil", "‰"],
    ["prime", "′"],
    ["Prime", "″"],
    ["lsaquo", "‹"],
    ["rsaquo", "›"],
    ["oline", "‾"],
    ["frasl", "⁄"],
    ["euro", "€"],
    ["image", "ℑ"],
    ["weierp", "℘"],
    ["real", "ℜ"],
    ["trade", "™"],
    ["alefsym", "ℵ"],
    ["larr", "←"],
    ["uarr", "↑"],
    ["rarr", "→"],
    ["darr", "↓"],
    ["harr", "↔"],
    ["crarr", "↵"],
    ["lArr", "⇐"],
    ["uArr", "⇑"],
    ["rArr", "⇒"],
    ["dArr", "⇓"],
    ["hArr", "⇔"],
    ["forall", "∀"],
    ["part", "∂"],
    ["exist", "∃"],
    ["empty", "∅"],
    ["nabla", "∇"],
    ["isin", "∈"],
    ["notin", "∉"],
    ["ni", "∋"],
    ["prod", "∏"],
    ["sum", "∑"],
    ["minus", "−"],
    ["lowast", "∗"],
    ["radic", "√"],
    ["prop", "∝"],
    ["infin", "∞"],
    ["ang", "∠"],
    ["and", "∧"],
    ["or", "∨"],
    ["cap", "∩"],
    ["cup", "∪"],
    ["int", "∫"],
    ["there4", "∴"],
    ["sim", "∼"],
    ["cong", "≅"],
    ["asymp", "≈"],
    ["ne", "≠"],
    ["equiv", "≡"],
    ["le", "≤"],
    ["ge", "≥"],
    ["sub", "⊂"],
    ["sup", "⊃"],
    ["nsub", "⊄"],
    ["sube", "⊆"],
    ["supe", "⊇"],
    ["oplus", "⊕"],
    ["otimes", "⊗"],
    ["perp", "⊥"],
    ["sdot", "⋅"],
    ["lceil", "⌈"],
    ["rceil", "⌉"],
    ["lfloor", "⌊"],
    ["rfloor", "⌋"],
    ["lang", "〈"],
    ["rang", "〉"],
    ["loz", "◊"],
    ["spades", "♠"],
    ["clubs", "♣"],
    ["hearts", "♥"],
    ["diams", "♦"],
  ])
  function Ir(e) {
    let [t, n] = ey(e.jsxPragma || "React.createElement"),
      [r, o] = ey(e.jsxFragmentPragma || "React.Fragment")
    return { base: t, suffix: n, fragmentBase: r, fragmentSuffix: o }
  }
  function ey(e) {
    let t = e.indexOf(".")
    if (t === -1) t = e.length
    return [e.slice(0, t), e.slice(t)]
  }
  class ce {
    getPrefixCode() {
      return ""
    }
    getHoistedCode() {
      return ""
    }
    getSuffixCode() {
      return ""
    }
  }
  class xt extends ce {
    __init() {
      this.lastLineNumber = 1
    }
    __init2() {
      this.lastIndex = 0
    }
    __init3() {
      this.filenameVarName = null
    }
    __init4() {
      this.esmAutomaticImportNameResolutions = {}
    }
    __init5() {
      this.cjsAutomaticModuleNameResolutions = {}
    }
    constructor(e, t, n, r, o) {
      ;(super(),
        (this.rootTransformer = e),
        (this.tokens = t),
        (this.importProcessor = n),
        (this.nameManager = r),
        (this.options = o),
        xt.prototype.__init.call(this),
        xt.prototype.__init2.call(this),
        xt.prototype.__init3.call(this),
        xt.prototype.__init4.call(this),
        xt.prototype.__init5.call(this),
        (this.jsxPragmaInfo = Ir(o)),
        (this.isAutomaticRuntime = o.jsxRuntime === "automatic"),
        (this.jsxImportSource = o.jsxImportSource || "react"))
    }
    process() {
      if (this.tokens.matches1(s.jsxTagStart)) return (this.processJSXTag(), !0)
      return !1
    }
    getPrefixCode() {
      let e = ""
      if (this.filenameVarName)
        e += `const ${this.filenameVarName} = ${JSON.stringify(this.options.filePath || "")};`
      if (this.isAutomaticRuntime)
        if (this.importProcessor)
          for (let [t, n] of Object.entries(this.cjsAutomaticModuleNameResolutions))
            e += `var ${n} = require("${t}");`
        else {
          let { createElement: t, ...n } = this.esmAutomaticImportNameResolutions
          if (t) e += `import {createElement as ${t}} from "${this.jsxImportSource}";`
          let r = Object.entries(n)
            .map(([o, i]) => `${o} as ${i}`)
            .join(", ")
          if (r) {
            let o =
              this.jsxImportSource + (this.options.production ? "/jsx-runtime" : "/jsx-dev-runtime")
            e += `import {${r}} from "${o}";`
          }
        }
      return e
    }
    processJSXTag() {
      let { jsxRole: e, start: t } = this.tokens.currentToken(),
        n = this.options.production ? null : this.getElementLocationCode(t)
      if (this.isAutomaticRuntime && e !== Ne.KeyAfterPropSpread) this.transformTagToJSXFunc(n, e)
      else this.transformTagToCreateElement(n)
    }
    getElementLocationCode(e) {
      return `lineNumber: ${this.getLineNumberForIndex(e)}`
    }
    getLineNumberForIndex(e) {
      let t = this.tokens.code
      while (this.lastIndex < e && this.lastIndex < t.length) {
        if (
          t[this.lastIndex] ===
          `
`
        )
          this.lastLineNumber++
        this.lastIndex++
      }
      return this.lastLineNumber
    }
    transformTagToJSXFunc(e, t) {
      let n = t === Ne.StaticChildren
      this.tokens.replaceToken(this.getJSXFuncInvocationCode(n))
      let r = null
      if (this.tokens.matches1(s.jsxTagEnd))
        (this.tokens.replaceToken(`${this.getFragmentCode()}, {`),
          this.processAutomaticChildrenAndEndProps(t))
      else {
        if (
          (this.processTagIntro(),
          this.tokens.appendCode(", {"),
          (r = this.processProps(!0)),
          this.tokens.matches2(s.slash, s.jsxTagEnd))
        )
          this.tokens.appendCode("}")
        else if (this.tokens.matches1(s.jsxTagEnd))
          (this.tokens.removeToken(), this.processAutomaticChildrenAndEndProps(t))
        else throw Error("Expected either /> or > at the end of the tag.")
        if (r) this.tokens.appendCode(`, ${r}`)
      }
      if (!this.options.production) {
        if (r === null) this.tokens.appendCode(", void 0")
        this.tokens.appendCode(`, ${n}, ${this.getDevSource(e)}, this`)
      }
      this.tokens.removeInitialToken()
      while (!this.tokens.matches1(s.jsxTagEnd)) this.tokens.removeToken()
      this.tokens.replaceToken(")")
    }
    transformTagToCreateElement(e) {
      if (
        (this.tokens.replaceToken(this.getCreateElementInvocationCode()),
        this.tokens.matches1(s.jsxTagEnd))
      )
        (this.tokens.replaceToken(`${this.getFragmentCode()}, null`), this.processChildren(!0))
      else if (
        (this.processTagIntro(),
        this.processPropsObjectWithDevInfo(e),
        this.tokens.matches2(s.slash, s.jsxTagEnd))
      );
      else if (this.tokens.matches1(s.jsxTagEnd))
        (this.tokens.removeToken(), this.processChildren(!0))
      else throw Error("Expected either /> or > at the end of the tag.")
      this.tokens.removeInitialToken()
      while (!this.tokens.matches1(s.jsxTagEnd)) this.tokens.removeToken()
      this.tokens.replaceToken(")")
    }
    getJSXFuncInvocationCode(e) {
      if (this.options.production)
        if (e) return this.claimAutoImportedFuncInvocation("jsxs", "/jsx-runtime")
        else return this.claimAutoImportedFuncInvocation("jsx", "/jsx-runtime")
      else return this.claimAutoImportedFuncInvocation("jsxDEV", "/jsx-dev-runtime")
    }
    getCreateElementInvocationCode() {
      if (this.isAutomaticRuntime) return this.claimAutoImportedFuncInvocation("createElement", "")
      else {
        let { jsxPragmaInfo: e } = this
        return `${this.importProcessor ? this.importProcessor.getIdentifierReplacement(e.base) || e.base : e.base}${e.suffix}(`
      }
    }
    getFragmentCode() {
      if (this.isAutomaticRuntime)
        return this.claimAutoImportedName(
          "Fragment",
          this.options.production ? "/jsx-runtime" : "/jsx-dev-runtime",
        )
      else {
        let { jsxPragmaInfo: e } = this
        return (
          (this.importProcessor
            ? this.importProcessor.getIdentifierReplacement(e.fragmentBase) || e.fragmentBase
            : e.fragmentBase) + e.fragmentSuffix
        )
      }
    }
    claimAutoImportedFuncInvocation(e, t) {
      let n = this.claimAutoImportedName(e, t)
      if (this.importProcessor) return `${n}.call(void 0, `
      else return `${n}(`
    }
    claimAutoImportedName(e, t) {
      if (this.importProcessor) {
        let n = this.jsxImportSource + t
        if (!this.cjsAutomaticModuleNameResolutions[n])
          this.cjsAutomaticModuleNameResolutions[n] =
            this.importProcessor.getFreeIdentifierForPath(n)
        return `${this.cjsAutomaticModuleNameResolutions[n]}.${e}`
      } else {
        if (!this.esmAutomaticImportNameResolutions[e])
          this.esmAutomaticImportNameResolutions[e] = this.nameManager.claimFreeName(`_${e}`)
        return this.esmAutomaticImportNameResolutions[e]
      }
    }
    processTagIntro() {
      let e = this.tokens.currentIndex() + 1
      while (
        this.tokens.tokens[e].isType ||
        (!this.tokens.matches2AtIndex(e - 1, s.jsxName, s.jsxName) &&
          !this.tokens.matches2AtIndex(e - 1, s.greaterThan, s.jsxName) &&
          !this.tokens.matches1AtIndex(e, s.braceL) &&
          !this.tokens.matches1AtIndex(e, s.jsxTagEnd) &&
          !this.tokens.matches2AtIndex(e, s.slash, s.jsxTagEnd))
      )
        e++
      if (e === this.tokens.currentIndex() + 1) {
        let t = this.tokens.identifierName()
        if (cu(t)) this.tokens.replaceToken(`'${t}'`)
      }
      while (this.tokens.currentIndex() < e) this.rootTransformer.processToken()
    }
    processPropsObjectWithDevInfo(e) {
      let t = this.options.production ? "" : `__self: this, __source: ${this.getDevSource(e)}`
      if (!this.tokens.matches1(s.jsxName) && !this.tokens.matches1(s.braceL)) {
        if (t) this.tokens.appendCode(`, {${t}}`)
        else this.tokens.appendCode(", null")
        return
      }
      if ((this.tokens.appendCode(", {"), this.processProps(!1), t))
        this.tokens.appendCode(` ${t}}`)
      else this.tokens.appendCode("}")
    }
    processProps(e) {
      let t = null
      while (!0) {
        if (this.tokens.matches2(s.jsxName, s.eq)) {
          let n = this.tokens.identifierName()
          if (e && n === "key") {
            if (t !== null) this.tokens.appendCode(t.replace(/[^\n]/g, ""))
            ;(this.tokens.removeToken(), this.tokens.removeToken())
            let r = this.tokens.snapshot()
            ;(this.processPropValue(),
              (t = this.tokens.dangerouslyGetAndRemoveCodeSinceSnapshot(r)))
            continue
          } else (this.processPropName(n), this.tokens.replaceToken(": "), this.processPropValue())
        } else if (this.tokens.matches1(s.jsxName)) {
          let n = this.tokens.identifierName()
          ;(this.processPropName(n), this.tokens.appendCode(": true"))
        } else if (this.tokens.matches1(s.braceL))
          (this.tokens.replaceToken(""),
            this.rootTransformer.processBalancedCode(),
            this.tokens.replaceToken(""))
        else break
        this.tokens.appendCode(",")
      }
      return t
    }
    processPropName(e) {
      if (e.includes("-")) this.tokens.replaceToken(`'${e}'`)
      else this.tokens.copyToken()
    }
    processPropValue() {
      if (this.tokens.matches1(s.braceL))
        (this.tokens.replaceToken(""),
          this.rootTransformer.processBalancedCode(),
          this.tokens.replaceToken(""))
      else if (this.tokens.matches1(s.jsxTagStart)) this.processJSXTag()
      else this.processStringPropValue()
    }
    processStringPropValue() {
      let e = this.tokens.currentToken(),
        t = this.tokens.code.slice(e.start + 1, e.end - 1),
        n = ty(t),
        r = Yw(t)
      this.tokens.replaceToken(r + n)
    }
    processAutomaticChildrenAndEndProps(e) {
      if (e === Ne.StaticChildren)
        (this.tokens.appendCode(" children: ["),
          this.processChildren(!1),
          this.tokens.appendCode("]}"))
      else {
        if (e === Ne.OneChild) this.tokens.appendCode(" children: ")
        ;(this.processChildren(!1), this.tokens.appendCode("}"))
      }
    }
    processChildren(e) {
      let t = e
      while (!0) {
        if (this.tokens.matches2(s.jsxTagStart, s.slash)) return
        let n = !1
        if (this.tokens.matches1(s.braceL))
          if (this.tokens.matches2(s.braceL, s.braceR))
            (this.tokens.replaceToken(""), this.tokens.replaceToken(""))
          else
            (this.tokens.replaceToken(t ? ", " : ""),
              this.rootTransformer.processBalancedCode(),
              this.tokens.replaceToken(""),
              (n = !0))
        else if (this.tokens.matches1(s.jsxTagStart))
          (this.tokens.appendCode(t ? ", " : ""), this.processJSXTag(), (n = !0))
        else if (this.tokens.matches1(s.jsxText) || this.tokens.matches1(s.jsxEmptyText))
          n = this.processChildTextElement(t)
        else throw Error("Unexpected token when processing JSX children.")
        if (n) t = !0
      }
    }
    processChildTextElement(e) {
      let t = this.tokens.currentToken(),
        n = this.tokens.code.slice(t.start, t.end),
        r = ty(n),
        o = Qw(n)
      if (o === '""') return (this.tokens.replaceToken(r), !1)
      else return (this.tokens.replaceToken(`${e ? ", " : ""}${o}${r}`), !0)
    }
    getDevSource(e) {
      return `{fileName: ${this.getFilenameVarName()}, ${e}}`
    }
    getFilenameVarName() {
      if (!this.filenameVarName)
        this.filenameVarName = this.nameManager.claimFreeName("_jsxFileName")
      return this.filenameVarName
    }
  }
  function cu(e) {
    let t = e.charCodeAt(0)
    return t >= k.lowercaseA && t <= k.lowercaseZ
  }
  function Qw(e) {
    let t = "",
      n = "",
      r = !1,
      o = !1
    for (let i = 0; i < e.length; i++) {
      let a = e[i]
      if (a === " " || a === "\t" || a === "\r") {
        if (!r) n += a
      } else if (
        a ===
        `
`
      )
        ((n = ""), (r = !0))
      else {
        if (o && r) t += " "
        if (((t += n), (n = ""), a === "&")) {
          let { entity: l, newI: c } = ny(e, i + 1)
          ;((i = c - 1), (t += l))
        } else t += a
        ;((o = !0), (r = !1))
      }
    }
    if (!r) t += n
    return JSON.stringify(t)
  }
  function ty(e) {
    let t = 0,
      n = 0
    for (let r of e)
      if (
        r ===
        `
`
      )
        (t++, (n = 0))
      else if (r === " ") n++
    return (
      `
`.repeat(t) + " ".repeat(n)
    )
  }
  function Yw(e) {
    let t = ""
    for (let n = 0; n < e.length; n++) {
      let r = e[n]
      if (
        r ===
        `
`
      )
        if (/\s/.test(e[n + 1])) {
          t += " "
          while (n < e.length && /\s/.test(e[n + 1])) n++
        } else
          t += `
`
      else if (r === "&") {
        let { entity: o, newI: i } = ny(e, n + 1)
        ;((t += o), (n = i - 1))
      } else t += r
    }
    return JSON.stringify(t)
  }
  function ny(e, t) {
    let n = "",
      r = 0,
      o,
      i = t
    if (e[i] === "#") {
      let a = 10
      i++
      let l
      if (e[i] === "x") {
        ;((a = 16), i++, (l = i))
        while (i < e.length && ev(e.charCodeAt(i))) i++
      } else {
        l = i
        while (i < e.length && Zw(e.charCodeAt(i))) i++
      }
      if (e[i] === ";") {
        let c = e.slice(l, i)
        if (c) (i++, (o = String.fromCodePoint(parseInt(c, a))))
      }
    } else
      while (i < e.length && r++ < 10) {
        let a = e[i]
        if ((i++, a === ";")) {
          o = Zm.get(n)
          break
        }
        n += a
      }
    if (!o) return { entity: "&", newI: t }
    return { entity: o, newI: i }
  }
  function Zw(e) {
    return e >= k.digit0 && e <= k.digit9
  }
  function ev(e) {
    return (
      (e >= k.digit0 && e <= k.digit9) ||
      (e >= k.lowercaseA && e <= k.lowercaseF) ||
      (e >= k.uppercaseA && e <= k.uppercaseF)
    )
  }
  function Ks(e, t) {
    let n = Ir(t),
      r = new Set()
    for (let o = 0; o < e.tokens.length; o++) {
      let i = e.tokens[o]
      if (
        i.type === s.name &&
        !i.isType &&
        (i.identifierRole === O.Access ||
          i.identifierRole === O.ObjectShorthand ||
          i.identifierRole === O.ExportAccess) &&
        !i.shadowsGlobal
      )
        r.add(e.identifierNameForToken(i))
      if (i.type === s.jsxTagStart) r.add(n.base)
      if (
        i.type === s.jsxTagStart &&
        o + 1 < e.tokens.length &&
        e.tokens[o + 1].type === s.jsxTagEnd
      )
        (r.add(n.base), r.add(n.fragmentBase))
      if (i.type === s.jsxName && i.identifierRole === O.Access) {
        let a = e.identifierNameForToken(i)
        if (!cu(a) || e.tokens[o + 1].type === s.dot) r.add(e.identifierNameForToken(i))
      }
    }
    return r
  }
  class bt {
    __init() {
      this.nonTypeIdentifiers = new Set()
    }
    __init2() {
      this.importInfoByPath = new Map()
    }
    __init3() {
      this.importsToReplace = new Map()
    }
    __init4() {
      this.identifierReplacements = new Map()
    }
    __init5() {
      this.exportBindingsByLocalName = new Map()
    }
    constructor(e, t, n, r, o, i, a) {
      ;((this.nameManager = e),
        (this.tokens = t),
        (this.enableLegacyTypeScriptModuleInterop = n),
        (this.options = r),
        (this.isTypeScriptTransformEnabled = o),
        (this.keepUnusedImports = i),
        (this.helperManager = a),
        bt.prototype.__init.call(this),
        bt.prototype.__init2.call(this),
        bt.prototype.__init3.call(this),
        bt.prototype.__init4.call(this),
        bt.prototype.__init5.call(this))
    }
    preprocessTokens() {
      for (let e = 0; e < this.tokens.tokens.length; e++) {
        if (
          this.tokens.matches1AtIndex(e, s._import) &&
          !this.tokens.matches3AtIndex(e, s._import, s.name, s.eq)
        )
          this.preprocessImportAtIndex(e)
        if (
          this.tokens.matches1AtIndex(e, s._export) &&
          !this.tokens.matches2AtIndex(e, s._export, s.eq)
        )
          this.preprocessExportAtIndex(e)
      }
      this.generateImportReplacements()
    }
    pruneTypeOnlyImports() {
      this.nonTypeIdentifiers = Ks(this.tokens, this.options)
      for (let [e, t] of this.importInfoByPath.entries()) {
        if (
          t.hasBareImport ||
          t.hasStarExport ||
          t.exportStarNames.length > 0 ||
          t.namedExports.length > 0
        )
          continue
        if (
          [
            ...t.defaultNames,
            ...t.wildcardNames,
            ...t.namedImports.map(({ localName: r }) => r),
          ].every((r) => this.shouldAutomaticallyElideImportedName(r))
        )
          this.importsToReplace.set(e, "")
      }
    }
    shouldAutomaticallyElideImportedName(e) {
      return (
        this.isTypeScriptTransformEnabled &&
        !this.keepUnusedImports &&
        !this.nonTypeIdentifiers.has(e)
      )
    }
    generateImportReplacements() {
      for (let [e, t] of this.importInfoByPath.entries()) {
        let {
          defaultNames: n,
          wildcardNames: r,
          namedImports: o,
          namedExports: i,
          exportStarNames: a,
          hasStarExport: l,
        } = t
        if (
          n.length === 0 &&
          r.length === 0 &&
          o.length === 0 &&
          i.length === 0 &&
          a.length === 0 &&
          !l
        ) {
          this.importsToReplace.set(e, `require('${e}');`)
          continue
        }
        let c = this.getFreeIdentifierForPath(e),
          p
        if (this.enableLegacyTypeScriptModuleInterop) p = c
        else p = r.length > 0 ? r[0] : this.getFreeIdentifierForPath(e)
        let f = `var ${c} = require('${e}');`
        if (r.length > 0)
          for (let h of r) {
            let y = this.enableLegacyTypeScriptModuleInterop
              ? c
              : `${this.helperManager.getHelperName("interopRequireWildcard")}(${c})`
            f += ` var ${h} = ${y};`
          }
        else if (a.length > 0 && p !== c)
          f += ` var ${p} = ${this.helperManager.getHelperName("interopRequireWildcard")}(${c});`
        else if (n.length > 0 && p !== c)
          f += ` var ${p} = ${this.helperManager.getHelperName("interopRequireDefault")}(${c});`
        for (let { importedName: h, localName: y } of i)
          f += ` ${this.helperManager.getHelperName("createNamedExportFrom")}(${c}, '${y}', '${h}');`
        for (let h of a) f += ` exports.${h} = ${p};`
        if (l) f += ` ${this.helperManager.getHelperName("createStarExport")}(${c});`
        this.importsToReplace.set(e, f)
        for (let h of n) this.identifierReplacements.set(h, `${p}.default`)
        for (let { importedName: h, localName: y } of o)
          this.identifierReplacements.set(y, `${c}.${h}`)
      }
    }
    getFreeIdentifierForPath(e) {
      let t = e.split("/"),
        r = t[t.length - 1].replace(/\W/g, "")
      return this.nameManager.claimFreeName(`_${r}`)
    }
    preprocessImportAtIndex(e) {
      let t = [],
        n = [],
        r = []
      if (
        (e++,
        (this.tokens.matchesContextualAtIndex(e, m._type) ||
          this.tokens.matches1AtIndex(e, s._typeof)) &&
          !this.tokens.matches1AtIndex(e + 1, s.comma) &&
          !this.tokens.matchesContextualAtIndex(e + 1, m._from))
      )
        return
      if (this.tokens.matches1AtIndex(e, s.parenL)) return
      if (this.tokens.matches1AtIndex(e, s.name)) {
        if (
          (t.push(this.tokens.identifierNameAtIndex(e)),
          e++,
          this.tokens.matches1AtIndex(e, s.comma))
        )
          e++
      }
      if (this.tokens.matches1AtIndex(e, s.star))
        ((e += 2), n.push(this.tokens.identifierNameAtIndex(e)), e++)
      if (this.tokens.matches1AtIndex(e, s.braceL)) {
        let a = this.getNamedImports(e + 1)
        e = a.newIndex
        for (let l of a.namedImports)
          if (l.importedName === "default") t.push(l.localName)
          else r.push(l)
      }
      if (this.tokens.matchesContextualAtIndex(e, m._from)) e++
      if (!this.tokens.matches1AtIndex(e, s.string))
        throw Error("Expected string token at the end of import statement.")
      let o = this.tokens.stringValueAtIndex(e),
        i = this.getImportInfo(o)
      if (
        (i.defaultNames.push(...t),
        i.wildcardNames.push(...n),
        i.namedImports.push(...r),
        t.length === 0 && n.length === 0 && r.length === 0)
      )
        i.hasBareImport = !0
    }
    preprocessExportAtIndex(e) {
      if (
        this.tokens.matches2AtIndex(e, s._export, s._var) ||
        this.tokens.matches2AtIndex(e, s._export, s._let) ||
        this.tokens.matches2AtIndex(e, s._export, s._const)
      )
        this.preprocessVarExportAtIndex(e)
      else if (
        this.tokens.matches2AtIndex(e, s._export, s._function) ||
        this.tokens.matches2AtIndex(e, s._export, s._class)
      ) {
        let t = this.tokens.identifierNameAtIndex(e + 2)
        this.addExportBinding(t, t)
      } else if (this.tokens.matches3AtIndex(e, s._export, s.name, s._function)) {
        let t = this.tokens.identifierNameAtIndex(e + 3)
        this.addExportBinding(t, t)
      } else if (this.tokens.matches2AtIndex(e, s._export, s.braceL))
        this.preprocessNamedExportAtIndex(e)
      else if (this.tokens.matches2AtIndex(e, s._export, s.star))
        this.preprocessExportStarAtIndex(e)
    }
    preprocessVarExportAtIndex(e) {
      let t = 0
      for (let n = e + 2; ; n++)
        if (
          this.tokens.matches1AtIndex(n, s.braceL) ||
          this.tokens.matches1AtIndex(n, s.dollarBraceL) ||
          this.tokens.matches1AtIndex(n, s.bracketL)
        )
          t++
        else if (
          this.tokens.matches1AtIndex(n, s.braceR) ||
          this.tokens.matches1AtIndex(n, s.bracketR)
        )
          t--
        else if (t === 0 && !this.tokens.matches1AtIndex(n, s.name)) break
        else if (this.tokens.matches1AtIndex(1, s.eq)) {
          let r = this.tokens.currentToken().rhsEndIndex
          if (r == null) throw Error("Expected = token with an end index.")
          n = r - 1
        } else {
          let r = this.tokens.tokens[n]
          if (Ws(r)) {
            let o = this.tokens.identifierNameAtIndex(n)
            this.identifierReplacements.set(o, `exports.${o}`)
          }
        }
    }
    preprocessNamedExportAtIndex(e) {
      e += 2
      let { newIndex: t, namedImports: n } = this.getNamedImports(e)
      if (((e = t), this.tokens.matchesContextualAtIndex(e, m._from))) e++
      else {
        for (let { importedName: i, localName: a } of n) this.addExportBinding(i, a)
        return
      }
      if (!this.tokens.matches1AtIndex(e, s.string))
        throw Error("Expected string token at the end of import statement.")
      let r = this.tokens.stringValueAtIndex(e)
      this.getImportInfo(r).namedExports.push(...n)
    }
    preprocessExportStarAtIndex(e) {
      let t = null
      if (this.tokens.matches3AtIndex(e, s._export, s.star, s._as))
        ((e += 3), (t = this.tokens.identifierNameAtIndex(e)), (e += 2))
      else e += 3
      if (!this.tokens.matches1AtIndex(e, s.string))
        throw Error("Expected string token at the end of star export statement.")
      let n = this.tokens.stringValueAtIndex(e),
        r = this.getImportInfo(n)
      if (t !== null) r.exportStarNames.push(t)
      else r.hasStarExport = !0
    }
    getNamedImports(e) {
      let t = []
      while (!0) {
        if (this.tokens.matches1AtIndex(e, s.braceR)) {
          e++
          break
        }
        let n = nt(this.tokens, e)
        if (((e = n.endIndex), !n.isType))
          t.push({ importedName: n.leftName, localName: n.rightName })
        if (this.tokens.matches2AtIndex(e, s.comma, s.braceR)) {
          e += 2
          break
        } else if (this.tokens.matches1AtIndex(e, s.braceR)) {
          e++
          break
        } else if (this.tokens.matches1AtIndex(e, s.comma)) e++
        else throw Error(`Unexpected token: ${JSON.stringify(this.tokens.tokens[e])}`)
      }
      return { newIndex: e, namedImports: t }
    }
    getImportInfo(e) {
      let t = this.importInfoByPath.get(e)
      if (t) return t
      let n = {
        defaultNames: [],
        wildcardNames: [],
        namedImports: [],
        namedExports: [],
        hasBareImport: !1,
        exportStarNames: [],
        hasStarExport: !1,
      }
      return (this.importInfoByPath.set(e, n), n)
    }
    addExportBinding(e, t) {
      if (!this.exportBindingsByLocalName.has(e)) this.exportBindingsByLocalName.set(e, [])
      this.exportBindingsByLocalName.get(e).push(t)
    }
    claimImportCode(e) {
      let t = this.importsToReplace.get(e)
      return (this.importsToReplace.set(e, ""), t || "")
    }
    getIdentifierReplacement(e) {
      return this.identifierReplacements.get(e) || null
    }
    resolveExportBinding(e) {
      let t = this.exportBindingsByLocalName.get(e)
      if (!t || t.length === 0) return null
      return t.map((n) => `exports.${n}`).join(" = ")
    }
    getGlobalNames() {
      return new Set([
        ...this.identifierReplacements.keys(),
        ...this.exportBindingsByLocalName.keys(),
      ])
    }
  }
  var tv = 44,
    nv = 59,
    ry = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/",
    iy = new Uint8Array(64),
    rv = new Uint8Array(128)
  for (let e = 0; e < ry.length; e++) {
    let t = ry.charCodeAt(e)
    ;((iy[e] = t), (rv[t] = e))
  }
  function Ar(e, t, n) {
    let r = t - n
    r = r < 0 ? (-r << 1) | 1 : r << 1
    do {
      let o = r & 31
      if (((r >>>= 5), r > 0)) o |= 32
      e.write(iy[o])
    } while (r > 0)
    return t
  }
  var sy = 16384,
    oy =
      typeof TextDecoder < "u"
        ? new TextDecoder()
        : typeof Buffer < "u"
          ? {
              decode(e) {
                return Buffer.from(e.buffer, e.byteOffset, e.byteLength).toString()
              },
            }
          : {
              decode(e) {
                let t = ""
                for (let n = 0; n < e.length; n++) t += String.fromCharCode(e[n])
                return t
              },
            },
    sv = class {
      constructor() {
        ;((this.pos = 0), (this.out = ""), (this.buffer = new Uint8Array(sy)))
      }
      write(e) {
        let { buffer: t } = this
        if (((t[this.pos++] = e), this.pos === sy)) ((this.out += oy.decode(t)), (this.pos = 0))
      }
      flush() {
        let { buffer: e, out: t, pos: n } = this
        return n > 0 ? t + oy.decode(e.subarray(0, n)) : t
      }
    }
  function pu(e) {
    let t = new sv(),
      n = 0,
      r = 0,
      o = 0,
      i = 0
    for (let a = 0; a < e.length; a++) {
      let l = e[a]
      if (a > 0) t.write(nv)
      if (l.length === 0) continue
      let c = 0
      for (let p = 0; p < l.length; p++) {
        let f = l[p]
        if (p > 0) t.write(tv)
        if (((c = Ar(t, f[0], c)), f.length === 1)) continue
        if (((n = Ar(t, f[1], n)), (r = Ar(t, f[2], r)), (o = Ar(t, f[3], o)), f.length === 4))
          continue
        i = Ar(t, f[4], i)
      }
    }
    return t.flush()
  }
  var ov = Zr(ay(), 1)
  var hu = class {
    constructor() {
      ;((this._indexes = { __proto__: null }), (this.array = []))
    }
  }
  function py(e) {
    return e
  }
  function iv(e, t) {
    return py(e)._indexes[t]
  }
  function uy(e, t) {
    let n = iv(e, t)
    if (n !== void 0) return n
    let { array: r, _indexes: o } = py(e),
      i = r.push(t)
    return (o[t] = i - 1)
  }
  var av = 0,
    uv = 1,
    lv = 2,
    cv = 3,
    pv = 4,
    fy = -1,
    dy = class {
      constructor({ file: e, sourceRoot: t } = {}) {
        ;((this._names = new hu()),
          (this._sources = new hu()),
          (this._sourcesContent = []),
          (this._mappings = []),
          (this.file = e),
          (this.sourceRoot = t),
          (this._ignoreList = new hu()))
      }
    }
  function hy(e) {
    return e
  }
  var Qs = (e, t, n, r, o, i, a, l) => dv(!0, e, t, n, r, o, i, a, l)
  function fv(e) {
    let { _mappings: t, _sources: n, _sourcesContent: r, _names: o, _ignoreList: i } = hy(e)
    return (
      yv(t),
      {
        version: 3,
        file: e.file || void 0,
        names: o.array,
        sourceRoot: e.sourceRoot || void 0,
        sources: n.array,
        sourcesContent: r,
        mappings: t,
        ignoreList: i.array,
      }
    )
  }
  function my(e) {
    let t = fv(e)
    return Object.assign({}, t, { mappings: pu(t.mappings) })
  }
  function dv(e, t, n, r, o, i, a, l, c) {
    let { _mappings: p, _sources: f, _sourcesContent: h, _names: y } = hy(t),
      g = hv(p, n),
      x = mv(g, r)
    if (!o) {
      if (e && gv(g, x)) return
      return cy(g, x, [r])
    }
    ;(ly(i), ly(a))
    let w = uy(f, o),
      R = l ? uy(y, l) : fy
    if (w === h.length) h[w] = c != null ? c : null
    if (e && kv(g, x, w, i, a, R)) return
    return cy(g, x, l ? [r, w, i, a, R] : [r, w, i, a])
  }
  function ly(e) {}
  function hv(e, t) {
    for (let n = e.length; n <= t; n++) e[n] = []
    return e[t]
  }
  function mv(e, t) {
    let n = e.length
    for (let r = n - 1; r >= 0; n = r--) {
      let o = e[r]
      if (t >= o[av]) break
    }
    return n
  }
  function cy(e, t, n) {
    for (let r = e.length; r > t; r--) e[r] = e[r - 1]
    e[t] = n
  }
  function yv(e) {
    let { length: t } = e,
      n = t
    for (let r = n - 1; r >= 0; n = r, r--) if (e[r].length > 0) break
    if (n < t) e.length = n
  }
  function gv(e, t) {
    if (t === 0) return !0
    return e[t - 1].length === 1
  }
  function kv(e, t, n, r, o, i) {
    if (t === 0) return !1
    let a = e[t - 1]
    if (a.length === 1) return !1
    return n === a[uv] && r === a[lv] && o === a[cv] && i === (a.length === 5 ? a[pv] : fy)
  }
  function mu({ code: e, mappings: t }, n, r, o, i) {
    let a = xv(o, i),
      l = new dy({ file: r.compiledFilename }),
      c = 0,
      p = t[0]
    while (p === void 0 && c < t.length - 1) (c++, (p = t[c]))
    let f = 0,
      h = 0
    if (p !== h) Qs(l, f, 0, n, f, 0)
    for (let w = 0; w < e.length; w++) {
      if (w === p) {
        let R = p - h,
          T = a[c]
        Qs(l, f, R, n, f, T)
        while ((p === w || p === void 0) && c < t.length - 1) (c++, (p = t[c]))
      }
      if (e.charCodeAt(w) === k.lineFeed) {
        if ((f++, (h = w + 1), p !== h)) Qs(l, f, 0, n, f, 0)
      }
    }
    let { sourceRoot: y, sourcesContent: g, ...x } = my(l)
    return x
  }
  function xv(e, t) {
    let n = Array(t.length),
      r = 0,
      o = t[r].start,
      i = 0
    for (let a = 0; a < e.length; a++) {
      if (a === o) ((n[r] = o - i), r++, (o = t[r].start))
      if (e.charCodeAt(a) === k.lineFeed) i = a + 1
    }
    return n
  }
  var bv = {
    require: `
    import {createRequire as CREATE_REQUIRE_NAME} from "module";
    const require = CREATE_REQUIRE_NAME(import.meta.url);
  `,
    interopRequireWildcard: `
    function interopRequireWildcard(obj) {
      if (obj && obj.__esModule) {
        return obj;
      } else {
        var newObj = {};
        if (obj != null) {
          for (var key in obj) {
            if (Object.prototype.hasOwnProperty.call(obj, key)) {
              newObj[key] = obj[key];
            }
          }
        }
        newObj.default = obj;
        return newObj;
      }
    }
  `,
    interopRequireDefault: `
    function interopRequireDefault(obj) {
      return obj && obj.__esModule ? obj : { default: obj };
    }
  `,
    createNamedExportFrom: `
    function createNamedExportFrom(obj, localName, importedName) {
      Object.defineProperty(exports, localName, {enumerable: true, configurable: true, get: () => obj[importedName]});
    }
  `,
    createStarExport: `
    function createStarExport(obj) {
      Object.keys(obj)
        .filter((key) => key !== "default" && key !== "__esModule")
        .forEach((key) => {
          if (exports.hasOwnProperty(key)) {
            return;
          }
          Object.defineProperty(exports, key, {enumerable: true, configurable: true, get: () => obj[key]});
        });
    }
  `,
    nullishCoalesce: `
    function nullishCoalesce(lhs, rhsFn) {
      if (lhs != null) {
        return lhs;
      } else {
        return rhsFn();
      }
    }
  `,
    asyncNullishCoalesce: `
    async function asyncNullishCoalesce(lhs, rhsFn) {
      if (lhs != null) {
        return lhs;
      } else {
        return await rhsFn();
      }
    }
  `,
    optionalChain: `
    function optionalChain(ops) {
      let lastAccessLHS = undefined;
      let value = ops[0];
      let i = 1;
      while (i < ops.length) {
        const op = ops[i];
        const fn = ops[i + 1];
        i += 2;
        if ((op === 'optionalAccess' || op === 'optionalCall') && value == null) {
          return undefined;
        }
        if (op === 'access' || op === 'optionalAccess') {
          lastAccessLHS = value;
          value = fn(value);
        } else if (op === 'call' || op === 'optionalCall') {
          value = fn((...args) => value.call(lastAccessLHS, ...args));
          lastAccessLHS = undefined;
        }
      }
      return value;
    }
  `,
    asyncOptionalChain: `
    async function asyncOptionalChain(ops) {
      let lastAccessLHS = undefined;
      let value = ops[0];
      let i = 1;
      while (i < ops.length) {
        const op = ops[i];
        const fn = ops[i + 1];
        i += 2;
        if ((op === 'optionalAccess' || op === 'optionalCall') && value == null) {
          return undefined;
        }
        if (op === 'access' || op === 'optionalAccess') {
          lastAccessLHS = value;
          value = await fn(value);
        } else if (op === 'call' || op === 'optionalCall') {
          value = await fn((...args) => value.call(lastAccessLHS, ...args));
          lastAccessLHS = undefined;
        }
      }
      return value;
    }
  `,
    optionalChainDelete: `
    function optionalChainDelete(ops) {
      const result = OPTIONAL_CHAIN_NAME(ops);
      return result == null ? true : result;
    }
  `,
    asyncOptionalChainDelete: `
    async function asyncOptionalChainDelete(ops) {
      const result = await ASYNC_OPTIONAL_CHAIN_NAME(ops);
      return result == null ? true : result;
    }
  `,
  }
  class Pr {
    __init() {
      this.helperNames = {}
    }
    __init2() {
      this.createRequireName = null
    }
    constructor(e) {
      ;((this.nameManager = e), Pr.prototype.__init.call(this), Pr.prototype.__init2.call(this))
    }
    getHelperName(e) {
      let t = this.helperNames[e]
      if (t) return t
      return ((t = this.nameManager.claimFreeName(`_${e}`)), (this.helperNames[e] = t), t)
    }
    emitHelpers() {
      let e = ""
      if (this.helperNames.optionalChainDelete) this.getHelperName("optionalChain")
      if (this.helperNames.asyncOptionalChainDelete) this.getHelperName("asyncOptionalChain")
      for (let [t, n] of Object.entries(bv)) {
        let r = this.helperNames[t],
          o = n
        if (t === "optionalChainDelete")
          o = o.replace("OPTIONAL_CHAIN_NAME", this.helperNames.optionalChain)
        else if (t === "asyncOptionalChainDelete")
          o = o.replace("ASYNC_OPTIONAL_CHAIN_NAME", this.helperNames.asyncOptionalChain)
        else if (t === "require") {
          if (this.createRequireName === null)
            this.createRequireName = this.nameManager.claimFreeName("_createRequire")
          o = o.replace(/CREATE_REQUIRE_NAME/g, this.createRequireName)
        }
        if (r) ((e += " "), (e += o.replace(t, r).replace(/\s+/g, " ").trim()))
      }
      return e
    }
  }
  function Ys(e, t, n) {
    if (!wv(e, n)) return
    vv(e, t, n)
  }
  function wv(e, t) {
    for (let n of e.tokens)
      if (n.type === s.name && !n.isType && Wm(n) && t.has(e.identifierNameForToken(n))) return !0
    return !1
  }
  function vv(e, t, n) {
    let r = [],
      o = t.length - 1
    for (let i = e.tokens.length - 1; ; i--) {
      while (r.length > 0 && r[r.length - 1].startTokenIndex === i + 1) r.pop()
      while (o >= 0 && t[o].endTokenIndex === i + 1) (r.push(t[o]), o--)
      if (i < 0) break
      let a = e.tokens[i],
        l = e.identifierNameForToken(a)
      if (r.length > 1 && !a.isType && a.type === s.name && n.has(l)) {
        if (Jm(a)) yy(r[r.length - 1], e, l)
        else if (Gm(a)) {
          let c = r.length - 1
          while (c > 0 && !r[c].isFunctionScope) c--
          if (c < 0) throw Error("Did not find parent function scope.")
          yy(r[c], e, l)
        }
      }
    }
    if (r.length > 0) throw Error("Expected empty scope stack after processing file.")
  }
  function yy(e, t, n) {
    for (let r = e.startTokenIndex; r < e.endTokenIndex; r++) {
      let o = t.tokens[r]
      if ((o.type === s.name || o.type === s.jsxName) && t.identifierNameForToken(o) === n)
        o.shadowsGlobal = !0
    }
  }
  function yu(e, t) {
    let n = []
    for (let r of t) if (r.type === s.name) n.push(e.slice(r.start, r.end))
    return n
  }
  class Cr {
    __init() {
      this.usedNames = new Set()
    }
    constructor(e, t) {
      ;(Cr.prototype.__init.call(this), (this.usedNames = new Set(yu(e, t))))
    }
    claimFreeName(e) {
      let t = this.findFreeName(e)
      return (this.usedNames.add(t), t)
    }
    findFreeName(e) {
      if (!this.usedNames.has(e)) return e
      let t = 2
      while (this.usedNames.has(e + String(t))) t++
      return e + String(t)
    }
  }
  var By = Zr(_u())
  var Y = Zr(_u()),
    Vv = Y.union(
      Y.lit("jsx"),
      Y.lit("typescript"),
      Y.lit("flow"),
      Y.lit("imports"),
      Y.lit("react-hot-loader"),
      Y.lit("jest"),
    ),
    Wv = Y.iface([], { compiledFilename: "string" }),
    Jv = Y.iface([], {
      transforms: Y.array("Transform"),
      disableESTransforms: Y.opt("boolean"),
      jsxRuntime: Y.opt(Y.union(Y.lit("classic"), Y.lit("automatic"), Y.lit("preserve"))),
      production: Y.opt("boolean"),
      jsxImportSource: Y.opt("string"),
      jsxPragma: Y.opt("string"),
      jsxFragmentPragma: Y.opt("string"),
      keepUnusedImports: Y.opt("boolean"),
      preserveDynamicImport: Y.opt("boolean"),
      injectCreateRequireForImportRequire: Y.opt("boolean"),
      enableLegacyTypeScriptModuleInterop: Y.opt("boolean"),
      enableLegacyBabel5ModuleInterop: Y.opt("boolean"),
      sourceMapOptions: Y.opt("SourceMapOptions"),
      filePath: Y.opt("string"),
    }),
    Gv = { Transform: Vv, SourceMapOptions: Wv, Options: Jv },
    Oy = Gv
  var { Options: zv } = By.createCheckers(Oy)
  function Ny(e) {
    zv.strictCheck(e)
  }
  function Tu() {
    ;(_(), pe(!1))
  }
  function Eu(e) {
    ;(_(), Dr(e))
  }
  function Ge(e) {
    ;(N(), to(e))
  }
  function Mn() {
    ;(N(), (u.tokens[u.tokens.length - 1].identifierRole = O.ImportDeclaration))
  }
  function to(e) {
    let t
    if (u.scopeDepth === 0) t = O.TopLevelDeclaration
    else if (e) t = O.BlockScopedDeclaration
    else t = O.FunctionScopedDeclaration
    u.tokens[u.tokens.length - 1].identifierRole = t
  }
  function Dr(e) {
    switch (u.type) {
      case s._this: {
        let t = F(0)
        ;(_(), M(t))
        return
      }
      case s._yield:
      case s.name: {
        ;((u.type = s.name), Ge(e))
        return
      }
      case s.bracketL: {
        ;(_(), Lr(s.bracketR, e, !0))
        return
      }
      case s.braceL:
        jr(!0, e)
        return
      default:
        D()
    }
  }
  function Lr(e, t, n = !1, r = !1, o = 0) {
    let i = !0,
      a = !1,
      l = u.tokens.length
    while (!v(e) && !u.error) {
      if (i) i = !1
      else if (
        (S(s.comma), (u.tokens[u.tokens.length - 1].contextId = o), !a && u.tokens[l].isType)
      )
        ((u.tokens[u.tokens.length - 1].isType = !0), (a = !0))
      if (n && d(s.comma));
      else if (v(e)) break
      else if (d(s.ellipsis)) {
        ;(Eu(t), Dy(), v(s.comma), S(e))
        break
      } else Xv(r, t)
    }
  }
  function Xv(e, t) {
    if (e) Mr([m._public, m._protected, m._private, m._readonly, m._override])
    ;(Nr(t), Dy(), Nr(t, !0))
  }
  function Dy() {
    if (G) My()
    else if (V) Ly()
  }
  function Nr(e, t = !1) {
    if (!t) Dr(e)
    if (!v(s.eq)) return
    let n = u.tokens.length - 1
    ;(pe(), (u.tokens[n].rhsEndIndex = u.tokens.length))
  }
  function Au() {
    return d(s.name)
  }
  function Kv() {
    return (
      d(s.name) ||
      Boolean(u.type & s.IS_KEYWORD) ||
      d(s.string) ||
      d(s.num) ||
      d(s.bigint) ||
      d(s.decimal)
    )
  }
  function Uy() {
    let e = u.snapshot()
    if (
      (_(),
      (d(s.bracketL) || d(s.braceL) || d(s.star) || d(s.ellipsis) || d(s.hash) || Kv()) && !ye())
    )
      return !0
    else return (u.restoreFromSnapshot(e), !1)
  }
  function Mr(e) {
    while (!0) if (Vy(e) === null) break
  }
  function Vy(e) {
    if (!d(s.name)) return null
    let t = u.contextualKeyword
    if (e.indexOf(t) !== -1 && Uy()) {
      switch (t) {
        case m._readonly:
          u.tokens[u.tokens.length - 1].type = s._readonly
          break
        case m._abstract:
          u.tokens[u.tokens.length - 1].type = s._abstract
          break
        case m._static:
          u.tokens[u.tokens.length - 1].type = s._static
          break
        case m._public:
          u.tokens[u.tokens.length - 1].type = s._public
          break
        case m._private:
          u.tokens[u.tokens.length - 1].type = s._private
          break
        case m._protected:
          u.tokens[u.tokens.length - 1].type = s._protected
          break
        case m._override:
          u.tokens[u.tokens.length - 1].type = s._override
          break
        case m._declare:
          u.tokens[u.tokens.length - 1].type = s._declare
          break
        default:
          break
      }
      return t
    }
    return null
  }
  function Hr() {
    N()
    while (v(s.dot)) N()
  }
  function Qv() {
    if ((Hr(), !ye() && d(s.lessThan))) Hn()
  }
  function Yv() {
    ;(_(), Fn())
  }
  function Zv() {
    _()
  }
  function eR() {
    if ((S(s._typeof), d(s._import))) Wy()
    else Hr()
    if (!ye() && d(s.lessThan)) Hn()
  }
  function Wy() {
    if ((S(s._import), S(s.parenL), S(s.string), S(s.parenR), v(s.dot))) Hr()
    if (d(s.lessThan)) Hn()
  }
  function tR() {
    v(s._const)
    let e = v(s._in),
      t = le(m._out)
    if ((v(s._const), (e || t) && !d(s.name))) u.tokens[u.tokens.length - 1].type = s.name
    else N()
    if (v(s._extends)) ae()
    if (v(s.eq)) ae()
  }
  function Jt() {
    if (d(s.lessThan)) ro()
  }
  function ro() {
    let e = F(0)
    if (d(s.lessThan) || d(s.typeParameterStart)) _()
    else D()
    while (!v(s.greaterThan) && !u.error) (tR(), v(s.comma))
    M(e)
  }
  function Ou(e) {
    let t = e === s.arrow
    if ((Jt(), S(s.parenL), u.scopeDepth++, nR(!1), u.scopeDepth--, t)) Fr(e)
    else if (d(e)) Fr(e)
  }
  function nR(e) {
    Lr(s.parenR, e)
  }
  function no() {
    if (!v(s.comma)) ne()
  }
  function jy() {
    ;(Ou(s.colon), no())
  }
  function rR() {
    let e = u.snapshot()
    _()
    let t = v(s.name) && d(s.colon)
    return (u.restoreFromSnapshot(e), t)
  }
  function Jy() {
    if (!(d(s.bracketL) && rR())) return !1
    let e = F(0)
    return (S(s.bracketL), N(), Fn(), S(s.bracketR), dn(), no(), M(e), !0)
  }
  function Fy(e) {
    if ((v(s.question), !e && (d(s.parenL) || d(s.lessThan)))) (Ou(s.colon), no())
    else (dn(), no())
  }
  function sR() {
    if (d(s.parenL) || d(s.lessThan)) {
      jy()
      return
    }
    if (d(s._new)) {
      if ((_(), d(s.parenL) || d(s.lessThan))) jy()
      else Fy(!1)
      return
    }
    let e = !!Vy([m._readonly])
    if (Jy()) return
    if ((C(m._get) || C(m._set)) && Uy());
    ;(hn(-1), Fy(e))
  }
  function oR() {
    Gy()
  }
  function Gy() {
    S(s.braceL)
    while (!v(s.braceR) && !u.error) sR()
  }
  function iR() {
    let e = u.snapshot(),
      t = aR()
    return (u.restoreFromSnapshot(e), t)
  }
  function aR() {
    if ((_(), v(s.plus) || v(s.minus))) return C(m._readonly)
    if (C(m._readonly)) _()
    if (!d(s.bracketL)) return !1
    if ((_(), !Au())) return !1
    return (_(), d(s._in))
  }
  function uR() {
    ;(N(), S(s._in), ae())
  }
  function lR() {
    if ((S(s.braceL), d(s.plus) || d(s.minus))) (_(), oe(m._readonly))
    else le(m._readonly)
    if ((S(s.bracketL), uR(), le(m._as))) ae()
    if ((S(s.bracketR), d(s.plus) || d(s.minus))) (_(), S(s.question))
    else v(s.question)
    ;(RR(), ne(), S(s.braceR))
  }
  function cR() {
    S(s.bracketL)
    while (!v(s.bracketR) && !u.error) (pR(), v(s.comma))
  }
  function pR() {
    if (v(s.ellipsis)) ae()
    else (ae(), v(s.question))
    if (v(s.colon)) ae()
  }
  function fR() {
    ;(S(s.parenL), ae(), S(s.parenR))
  }
  function dR() {
    ;(tt(), tt())
    while (!d(s.backQuote) && !u.error) (S(s.dollarBraceL), ae(), tt(), tt())
    _()
  }
  var Vt
  ;(function (e) {
    e[(e.TSFunctionType = 0)] = "TSFunctionType"
    let n = 1
    e[(e.TSConstructorType = n)] = "TSConstructorType"
    let r = n + 1
    e[(e.TSAbstractConstructorType = r)] = "TSAbstractConstructorType"
  })(Vt || (Vt = {}))
  function Iu(e) {
    if (e === Vt.TSAbstractConstructorType) oe(m._abstract)
    if (e === Vt.TSConstructorType || e === Vt.TSAbstractConstructorType) S(s._new)
    let t = u.inDisallowConditionalTypesContext
    ;((u.inDisallowConditionalTypesContext = !1),
      Ou(s.arrow),
      (u.inDisallowConditionalTypesContext = t))
  }
  function hR() {
    switch (u.type) {
      case s.name:
        Qv()
        return
      case s._void:
      case s._null:
        _()
        return
      case s.string:
      case s.num:
      case s.bigint:
      case s.decimal:
      case s._true:
      case s._false:
        Wt()
        return
      case s.minus:
        ;(_(), Wt())
        return
      case s._this: {
        if ((Zv(), C(m._is) && !ye())) Yv()
        return
      }
      case s._typeof:
        eR()
        return
      case s._import:
        Wy()
        return
      case s.braceL:
        if (iR()) lR()
        else oR()
        return
      case s.bracketL:
        cR()
        return
      case s.parenL:
        fR()
        return
      case s.backQuote:
        dR()
        return
      default:
        if (u.type & s.IS_KEYWORD) {
          ;(_(), (u.tokens[u.tokens.length - 1].type = s.name))
          return
        }
        break
    }
    D()
  }
  function mR() {
    hR()
    while (!ye() && v(s.bracketL)) if (!v(s.bracketR)) (ae(), S(s.bracketR))
  }
  function yR() {
    if ((oe(m._infer), N(), d(s._extends))) {
      let e = u.snapshot()
      S(s._extends)
      let t = u.inDisallowConditionalTypesContext
      if (
        ((u.inDisallowConditionalTypesContext = !0),
        ae(),
        (u.inDisallowConditionalTypesContext = t),
        u.error || (!u.inDisallowConditionalTypesContext && d(s.question)))
      )
        u.restoreFromSnapshot(e)
    }
  }
  function Pu() {
    if (C(m._keyof) || C(m._unique) || C(m._readonly)) (_(), Pu())
    else if (C(m._infer)) yR()
    else {
      let e = u.inDisallowConditionalTypesContext
      ;((u.inDisallowConditionalTypesContext = !1), mR(), (u.inDisallowConditionalTypesContext = e))
    }
  }
  function Hy() {
    if ((v(s.bitwiseAND), Pu(), d(s.bitwiseAND))) while (v(s.bitwiseAND)) Pu()
  }
  function gR() {
    if ((v(s.bitwiseOR), Hy(), d(s.bitwiseOR))) while (v(s.bitwiseOR)) Hy()
  }
  function kR() {
    if (d(s.lessThan)) return !0
    return d(s.parenL) && bR()
  }
  function xR() {
    if (d(s.name) || d(s._this)) return (_(), !0)
    if (d(s.braceL) || d(s.bracketL)) {
      let e = 1
      _()
      while (e > 0 && !u.error) {
        if (d(s.braceL) || d(s.bracketL)) e++
        else if (d(s.braceR) || d(s.bracketR)) e--
        _()
      }
      return !0
    }
    return !1
  }
  function bR() {
    let e = u.snapshot(),
      t = wR()
    return (u.restoreFromSnapshot(e), t)
  }
  function wR() {
    if ((_(), d(s.parenR) || d(s.ellipsis))) return !0
    if (xR()) {
      if (d(s.colon) || d(s.comma) || d(s.question) || d(s.eq)) return !0
      if (d(s.parenR)) {
        if ((_(), d(s.arrow))) return !0
      }
    }
    return !1
  }
  function Fr(e) {
    let t = F(0)
    if ((S(e), !SR())) ae()
    M(t)
  }
  function vR() {
    if (d(s.colon)) Fr(s.colon)
  }
  function dn() {
    if (d(s.colon)) Fn()
  }
  function RR() {
    if (v(s.colon)) ae()
  }
  function SR() {
    let e = u.snapshot()
    if (C(m._asserts))
      if ((_(), le(m._is))) return (ae(), !0)
      else if (Au() || d(s._this)) {
        if ((_(), le(m._is))) ae()
        return !0
      } else return (u.restoreFromSnapshot(e), !1)
    else if (Au() || d(s._this))
      if ((_(), C(m._is) && !ye())) return (_(), ae(), !0)
      else return (u.restoreFromSnapshot(e), !1)
    return !1
  }
  function Fn() {
    let e = F(0)
    ;(S(s.colon), ae(), M(e))
  }
  function ae() {
    if ((qy(), u.inDisallowConditionalTypesContext || ye() || !v(s._extends))) return
    let e = u.inDisallowConditionalTypesContext
    ;((u.inDisallowConditionalTypesContext = !0),
      qy(),
      (u.inDisallowConditionalTypesContext = e),
      S(s.question),
      ae(),
      S(s.colon),
      ae())
  }
  function _R() {
    return C(m._abstract) && re() === s._new
  }
  function qy() {
    if (kR()) {
      Iu(Vt.TSFunctionType)
      return
    }
    if (d(s._new)) {
      Iu(Vt.TSConstructorType)
      return
    } else if (_R()) {
      Iu(Vt.TSAbstractConstructorType)
      return
    }
    gR()
  }
  function zy() {
    let e = F(1)
    ;(ae(), S(s.greaterThan), M(e), qn())
  }
  function Xy() {
    if (v(s.jsxTagStart)) {
      u.tokens[u.tokens.length - 1].type = s.typeParameterStart
      let e = F(1)
      while (!d(s.greaterThan) && !u.error) (ae(), v(s.comma))
      ;(Le(), M(e))
    }
  }
  function Ky() {
    while (!d(s.braceL) && !u.error) (TR(), v(s.comma))
  }
  function TR() {
    if ((Hr(), d(s.lessThan))) Hn()
  }
  function ER() {
    if ((Ge(!1), Jt(), v(s._extends))) Ky()
    Gy()
  }
  function IR() {
    ;(Ge(!1), Jt(), S(s.eq), ae(), ne())
  }
  function AR() {
    if (d(s.string)) Wt()
    else N()
    if (v(s.eq)) {
      let e = u.tokens.length - 1
      ;(pe(), (u.tokens[e].rhsEndIndex = u.tokens.length))
    }
  }
  function Bu() {
    ;(Ge(!1), S(s.braceL))
    while (!v(s.braceR) && !u.error) (AR(), v(s.comma))
  }
  function Nu() {
    ;(S(s.braceL), $n(s.braceR))
  }
  function Cu() {
    if ((Ge(!1), v(s.dot))) Cu()
    else Nu()
  }
  function Qy() {
    if (C(m._global)) N()
    else if (d(s.string)) Ve()
    else D()
    if (d(s.braceL)) Nu()
    else ne()
  }
  function so() {
    ;(Mn(), S(s.eq), CR(), ne())
  }
  function PR() {
    return C(m._require) && re() === s.parenL
  }
  function CR() {
    if (PR()) OR()
    else Hr()
  }
  function OR() {
    if ((oe(m._require), S(s.parenL), !d(s.string))) D()
    ;(Wt(), S(s.parenR))
  }
  function BR() {
    if ($e()) return !1
    switch (u.type) {
      case s._function: {
        let e = F(1)
        _()
        let t = u.start
        return (wt(t, !0), M(e), !0)
      }
      case s._class: {
        let e = F(1)
        return (Rt(!0, !1), M(e), !0)
      }
      case s._const:
        if (d(s._const) && Nn(m._enum)) {
          let e = F(1)
          return (
            S(s._const),
            oe(m._enum),
            (u.tokens[u.tokens.length - 1].type = s._enum),
            Bu(),
            M(e),
            !0
          )
        }
      case s._var:
      case s._let: {
        let e = F(1)
        return ($r(u.type !== s._var), M(e), !0)
      }
      case s.name: {
        let e = F(1),
          t = u.contextualKeyword,
          n = !1
        if (t === m._global) (Qy(), (n = !0))
        else n = oo(t, !0)
        return (M(e), n)
      }
      default:
        return !1
    }
  }
  function $y() {
    return oo(u.contextualKeyword, !0)
  }
  function NR(e) {
    switch (e) {
      case m._declare: {
        let t = u.tokens.length - 1
        if (BR()) return ((u.tokens[t].type = s._declare), !0)
        break
      }
      case m._global:
        if (d(s.braceL)) return (Nu(), !0)
        break
      default:
        return oo(e, !1)
    }
    return !1
  }
  function oo(e, t) {
    switch (e) {
      case m._abstract:
        if (jn(t) && d(s._class))
          return ((u.tokens[u.tokens.length - 1].type = s._abstract), Rt(!0, !1), !0)
        break
      case m._enum:
        if (jn(t) && d(s.name)) return ((u.tokens[u.tokens.length - 1].type = s._enum), Bu(), !0)
        break
      case m._interface:
        if (jn(t) && d(s.name)) {
          let n = F(t ? 2 : 1)
          return (ER(), M(n), !0)
        }
        break
      case m._module:
        if (jn(t)) {
          if (d(s.string)) {
            let n = F(t ? 2 : 1)
            return (Qy(), M(n), !0)
          } else if (d(s.name)) {
            let n = F(t ? 2 : 1)
            return (Cu(), M(n), !0)
          }
        }
        break
      case m._namespace:
        if (jn(t) && d(s.name)) {
          let n = F(t ? 2 : 1)
          return (Cu(), M(n), !0)
        }
        break
      case m._type:
        if (jn(t) && d(s.name)) {
          let n = F(t ? 2 : 1)
          return (IR(), M(n), !0)
        }
        break
      default:
        break
    }
    return !1
  }
  function jn(e) {
    if (e) return (_(), !0)
    else return !$e()
  }
  function DR() {
    let e = u.snapshot()
    if ((ro(), vt(), vR(), S(s.arrow), u.error)) return (u.restoreFromSnapshot(e), !1)
    return (mn(!0), !0)
  }
  function Du() {
    if (u.type === s.bitShiftL) ((u.pos -= 1), L(s.lessThan))
    Hn()
  }
  function Hn() {
    let e = F(0)
    S(s.lessThan)
    while (!d(s.greaterThan) && !u.error) (ae(), v(s.comma))
    if (!e) (M(e), zs(), S(s.greaterThan), (u.tokens[u.tokens.length - 1].isType = !0))
    else (S(s.greaterThan), M(e))
  }
  function Lu() {
    if (d(s.name))
      switch (u.contextualKeyword) {
        case m._abstract:
        case m._declare:
        case m._enum:
        case m._interface:
        case m._module:
        case m._namespace:
        case m._type:
          return !0
        default:
          break
      }
    return !1
  }
  function Yy(e, t) {
    if (d(s.colon)) Fr(s.colon)
    if (!d(s.braceL) && $e()) {
      let n = u.tokens.length - 1
      while (
        n >= 0 &&
        (u.tokens[n].start >= e ||
          u.tokens[n].type === s._default ||
          u.tokens[n].type === s._export)
      )
        ((u.tokens[n].isType = !0), n--)
      return
    }
    mn(!1, t)
  }
  function Zy(e, t, n) {
    if (!ye() && v(s.bang)) {
      u.tokens[u.tokens.length - 1].type = s.nonNullAssertion
      return
    }
    if (d(s.lessThan) || d(s.bitShiftL)) {
      let r = u.snapshot()
      if (!t && Mu()) {
        if (DR()) return
      }
      if ((Du(), !t && v(s.parenL))) ((u.tokens[u.tokens.length - 1].subscriptStartIndex = e), ze())
      else if (d(s.backQuote)) io()
      else if (
        u.type === s.greaterThan ||
        (u.type !== s.parenL && Boolean(u.type & s.IS_EXPRESSION_START) && !ye())
      )
        D()
      if (u.error) u.restoreFromSnapshot(r)
      else return
    } else if (!t && d(s.questionDot) && re() === s.lessThan)
      (_(),
        (u.tokens[e].isOptionalChainStart = !0),
        (u.tokens[u.tokens.length - 1].subscriptStartIndex = e),
        Hn(),
        S(s.parenL),
        ze())
    qr(e, t, n)
  }
  function eg() {
    if (v(s._import)) {
      if (C(m._type) && re() !== s.eq) oe(m._type)
      return (so(), !0)
    } else if (v(s.eq)) return (fe(), ne(), !0)
    else if (le(m._as)) return (oe(m._namespace), N(), ne(), !0)
    else {
      if (C(m._type)) {
        let e = re()
        if (e === s.braceL || e === s.star) _()
      }
      return !1
    }
  }
  function tg() {
    if ((N(), d(s.comma) || d(s.braceR))) {
      u.tokens[u.tokens.length - 1].identifierRole = O.ImportDeclaration
      return
    }
    if ((N(), d(s.comma) || d(s.braceR))) {
      ;((u.tokens[u.tokens.length - 1].identifierRole = O.ImportDeclaration),
        (u.tokens[u.tokens.length - 2].isType = !0),
        (u.tokens[u.tokens.length - 1].isType = !0))
      return
    }
    if ((N(), d(s.comma) || d(s.braceR))) {
      ;((u.tokens[u.tokens.length - 3].identifierRole = O.ImportAccess),
        (u.tokens[u.tokens.length - 1].identifierRole = O.ImportDeclaration))
      return
    }
    ;(N(),
      (u.tokens[u.tokens.length - 3].identifierRole = O.ImportAccess),
      (u.tokens[u.tokens.length - 1].identifierRole = O.ImportDeclaration),
      (u.tokens[u.tokens.length - 4].isType = !0),
      (u.tokens[u.tokens.length - 3].isType = !0),
      (u.tokens[u.tokens.length - 2].isType = !0),
      (u.tokens[u.tokens.length - 1].isType = !0))
  }
  function ng() {
    if ((N(), d(s.comma) || d(s.braceR))) {
      u.tokens[u.tokens.length - 1].identifierRole = O.ExportAccess
      return
    }
    if ((N(), d(s.comma) || d(s.braceR))) {
      ;((u.tokens[u.tokens.length - 1].identifierRole = O.ExportAccess),
        (u.tokens[u.tokens.length - 2].isType = !0),
        (u.tokens[u.tokens.length - 1].isType = !0))
      return
    }
    if ((N(), d(s.comma) || d(s.braceR))) {
      u.tokens[u.tokens.length - 3].identifierRole = O.ExportAccess
      return
    }
    ;(N(),
      (u.tokens[u.tokens.length - 3].identifierRole = O.ExportAccess),
      (u.tokens[u.tokens.length - 4].isType = !0),
      (u.tokens[u.tokens.length - 3].isType = !0),
      (u.tokens[u.tokens.length - 2].isType = !0),
      (u.tokens[u.tokens.length - 1].isType = !0))
  }
  function rg() {
    if (C(m._abstract) && re() === s._class) return ((u.type = s._abstract), _(), Rt(!0, !0), !0)
    if (C(m._interface)) {
      let e = F(2)
      return (oo(m._interface, !0), M(e), !0)
    }
    return !1
  }
  function sg() {
    if (u.type === s._const) {
      let e = gt()
      if (e.type === s.name && e.contextualKeyword === m._enum)
        return (S(s._const), oe(m._enum), (u.tokens[u.tokens.length - 1].type = s._enum), Bu(), !0)
    }
    return !1
  }
  function og(e) {
    let t = u.tokens.length
    Mr([m._abstract, m._readonly, m._declare, m._static, m._override])
    let n = u.tokens.length
    if (Jy()) {
      let o = e ? t - 1 : t
      for (let i = o; i < n; i++) u.tokens[i].isType = !0
      return !0
    }
    return !1
  }
  function ig(e) {
    if (!NR(e)) ne()
  }
  function ag() {
    let e = le(m._declare)
    if (e) u.tokens[u.tokens.length - 1].type = s._declare
    let t = !1
    if (d(s.name))
      if (e) {
        let n = F(2)
        ;((t = $y()), M(n))
      } else t = $y()
    if (!t)
      if (e) {
        let n = F(2)
        ;(Se(!0), M(n))
      } else Se(!0)
  }
  function ug(e) {
    if (e && (d(s.lessThan) || d(s.bitShiftL))) Du()
    if (le(m._implements)) {
      u.tokens[u.tokens.length - 1].type = s._implements
      let t = F(1)
      ;(Ky(), M(t))
    }
  }
  function lg() {
    Jt()
  }
  function cg() {
    Jt()
  }
  function pg() {
    let e = F(0)
    if (!ye()) v(s.bang)
    ;(dn(), M(e))
  }
  function fg() {
    if (d(s.colon)) Fn()
  }
  function dg(e, t) {
    if (Bn) return LR(e, t)
    else return MR(e, t)
  }
  function LR(e, t) {
    if (!d(s.lessThan)) return Ue(e, t)
    let n = u.snapshot(),
      r = Ue(e, t)
    if (u.error) u.restoreFromSnapshot(n)
    else return r
    if (((u.type = s.typeParameterStart), ro(), (r = Ue(e, t)), !r)) D()
    return r
  }
  function MR(e, t) {
    if (!d(s.lessThan)) return Ue(e, t)
    let n = u.snapshot()
    ro()
    let r = Ue(e, t)
    if (!r) D()
    if (u.error) u.restoreFromSnapshot(n)
    else return r
    return Ue(e, t)
  }
  function hg() {
    if (d(s.colon)) {
      let e = u.snapshot()
      if ((Fr(s.colon), ke())) D()
      if (!d(s.arrow)) D()
      if (u.error) u.restoreFromSnapshot(e)
    }
    return v(s.arrow)
  }
  function Ly() {
    let e = F(0)
    ;(v(s.question), dn(), M(e))
  }
  function mg() {
    if (d(s.lessThan) || d(s.bitShiftL)) Du()
    ju()
  }
  function jR() {
    let e = !1,
      t = !1
    while (!0) {
      if (u.pos >= E.length) {
        D("Unterminated JSX contents")
        return
      }
      let n = E.charCodeAt(u.pos)
      if (n === k.lessThan || n === k.leftCurlyBrace) {
        if (u.pos === u.start) {
          if (n === k.lessThan) {
            ;(u.pos++, L(s.jsxTagStart))
            return
          }
          lu(n)
          return
        }
        if (e && !t) L(s.jsxEmptyText)
        else L(s.jsxText)
        return
      }
      if (n === k.lineFeed) e = !0
      else if (n !== k.space && n !== k.carriageReturn && n !== k.tab) t = !0
      u.pos++
    }
  }
  function FR(e) {
    u.pos++
    for (;;) {
      if (u.pos >= E.length) {
        D("Unterminated string constant")
        return
      }
      if (E.charCodeAt(u.pos) === e) {
        u.pos++
        break
      }
      u.pos++
    }
    L(s.string)
  }
  function HR() {
    let e
    do {
      if (u.pos > E.length) {
        D("Unexpectedly reached the end of input.")
        return
      }
      e = E.charCodeAt(++u.pos)
    } while (Re[e] || e === k.dash)
    L(s.jsxName)
  }
  function Fu() {
    Le()
  }
  function yg(e) {
    if ((Fu(), !v(s.colon))) {
      u.tokens[u.tokens.length - 1].identifierRole = e
      return
    }
    Fu()
  }
  function gg() {
    let e = u.tokens.length
    yg(O.Access)
    let t = !1
    while (d(s.dot)) ((t = !0), Le(), Fu())
    if (!t) {
      let n = u.tokens[e],
        r = E.charCodeAt(n.start)
      if (r >= k.lowercaseA && r <= k.lowercaseZ) n.identifierRole = null
    }
  }
  function qR() {
    switch (u.type) {
      case s.braceL:
        ;(_(), fe(), Le())
        return
      case s.jsxTagStart:
        ;(Hu(), Le())
        return
      case s.string:
        Le()
        return
      default:
        D("JSX value should be either an expression or a quoted JSX text")
    }
  }
  function $R() {
    ;(S(s.ellipsis), fe())
  }
  function UR(e) {
    if (d(s.jsxTagEnd)) return !1
    if ((gg(), V)) Xy()
    let t = !1
    while (!d(s.slash) && !d(s.jsxTagEnd) && !u.error) {
      if (v(s.braceL)) {
        ;((t = !0), S(s.ellipsis), pe(), Le())
        continue
      }
      if (
        t &&
        u.end - u.start === 3 &&
        E.charCodeAt(u.start) === k.lowercaseK &&
        E.charCodeAt(u.start + 1) === k.lowercaseE &&
        E.charCodeAt(u.start + 2) === k.lowercaseY
      )
        u.tokens[e].jsxRole = Ne.KeyAfterPropSpread
      if ((yg(O.ObjectKey), d(s.eq))) (Le(), qR())
    }
    let n = d(s.slash)
    if (n) Le()
    return n
  }
  function VR() {
    if (d(s.jsxTagEnd)) return
    gg()
  }
  function kg() {
    let e = u.tokens.length - 1
    u.tokens[e].jsxRole = Ne.NoChildren
    let t = 0
    if (!UR(e)) {
      Un()
      while (!0)
        switch (u.type) {
          case s.jsxTagStart:
            if ((Le(), d(s.slash))) {
              if ((Le(), VR(), u.tokens[e].jsxRole !== Ne.KeyAfterPropSpread)) {
                if (t === 1) u.tokens[e].jsxRole = Ne.OneChild
                else if (t > 1) u.tokens[e].jsxRole = Ne.StaticChildren
              }
              return
            }
            ;(t++, kg(), Un())
            break
          case s.jsxText:
            ;(t++, Un())
            break
          case s.jsxEmptyText:
            Un()
            break
          case s.braceL:
            if ((_(), d(s.ellipsis))) ($R(), Un(), (t += 2))
            else {
              if (!d(s.braceR)) (t++, fe())
              Un()
            }
            break
          default:
            D()
            return
        }
    }
  }
  function Hu() {
    ;(Le(), kg())
  }
  function Le() {
    ;(u.tokens.push(new Dn()), uu(), (u.start = u.pos))
    let e = E.charCodeAt(u.pos)
    if (kt[e]) HR()
    else if (e === k.quotationMark || e === k.apostrophe) FR(e)
    else
      switch ((++u.pos, e)) {
        case k.greaterThan:
          L(s.jsxTagEnd)
          break
        case k.lessThan:
          L(s.jsxTagStart)
          break
        case k.slash:
          L(s.slash)
          break
        case k.equalsTo:
          L(s.eq)
          break
        case k.leftCurlyBrace:
          L(s.braceL)
          break
        case k.dot:
          L(s.dot)
          break
        case k.colon:
          L(s.colon)
          break
        default:
          D()
      }
  }
  function Un() {
    ;(u.tokens.push(new Dn()), (u.start = u.pos), jR())
  }
  function xg(e) {
    if (d(s.question)) {
      let t = re()
      if (t === s.colon || t === s.comma || t === s.parenR) return
    }
    qu(e)
  }
  function bg() {
    if ((Gs(s.question), d(s.colon))) {
      if (V) Fn()
      else if (G) St()
    }
  }
  class wg {
    constructor(e) {
      this.stop = e
    }
  }
  function fe(e = !1) {
    if ((pe(e), d(s.comma))) while (v(s.comma)) pe(e)
  }
  function pe(e = !1, t = !1) {
    if (V) return dg(e, t)
    else if (G) return Pg(e, t)
    else return Ue(e, t)
  }
  function Ue(e, t) {
    if (d(s._yield)) return (iS(), !1)
    if (d(s.parenL) || d(s.name) || d(s._yield)) u.potentialArrowAt = u.start
    let n = WR(e)
    if (t) Ju()
    if (u.type & s.IS_ASSIGN) return (_(), pe(e), !1)
    return n
  }
  function WR(e) {
    if (GR(e)) return !0
    return (JR(e), !1)
  }
  function JR(e) {
    if (V || G) xg(e)
    else qu(e)
  }
  function qu(e) {
    if (v(s.question)) (pe(), S(s.colon), pe(e))
  }
  function GR(e) {
    let t = u.tokens.length
    if (qn()) return !0
    return (ao(t, -1, e), !1)
  }
  function ao(e, t, n) {
    if (V && (s._in & s.PRECEDENCE_MASK) > t && !ye() && (le(m._as) || le(m._satisfies))) {
      let o = F(1)
      ;(ae(), M(o), zs(), ao(e, t, n))
      return
    }
    let r = u.type & s.PRECEDENCE_MASK
    if (r > 0 && (!n || !d(s._in))) {
      if (r > t) {
        let o = u.type
        if ((_(), o === s.nullishCoalescing)) u.tokens[u.tokens.length - 1].nullishStartIndex = e
        let i = u.tokens.length
        if ((qn(), ao(i, o & s.IS_RIGHT_ASSOCIATIVE ? r - 1 : r, n), o === s.nullishCoalescing))
          (u.tokens[e].numNullishCoalesceStarts++,
            u.tokens[u.tokens.length - 1].numNullishCoalesceEnds++)
        ao(e, t, n)
      }
    }
  }
  function qn() {
    if (V && !Bn && v(s.lessThan)) return (zy(), !1)
    if (C(m._module) && ou() === k.leftCurlyBrace && !Vs()) return (aS(), !1)
    if (u.type & s.IS_PREFIX) return (_(), qn(), !1)
    if ($u()) return !0
    while (u.type & s.IS_POSTFIX && !ke()) {
      if (u.type === s.preIncDec) u.type = s.postIncDec
      _()
    }
    return !1
  }
  function $u() {
    let e = u.tokens.length
    if (Ve()) return !0
    if ((Uu(e), u.tokens.length > e && u.tokens[e].isOptionalChainStart))
      u.tokens[u.tokens.length - 1].isOptionalChainEnd = !0
    return !1
  }
  function Uu(e, t = !1) {
    if (G) Og(e, t)
    else Vu(e, t)
  }
  function Vu(e, t = !1) {
    let n = new wg(!1)
    do zR(e, t, n)
    while (!n.stop && !u.error)
  }
  function zR(e, t, n) {
    if (V) Zy(e, t, n)
    else if (G) Tg(e, t, n)
    else qr(e, t, n)
  }
  function qr(e, t, n) {
    if (!t && v(s.doubleColon)) (Wu(), (n.stop = !0), Uu(e, t))
    else if (d(s.questionDot)) {
      if (((u.tokens[e].isOptionalChainStart = !0), t && re() === s.parenL)) {
        n.stop = !0
        return
      }
      if ((_(), (u.tokens[u.tokens.length - 1].subscriptStartIndex = e), v(s.bracketL)))
        (fe(), S(s.bracketR))
      else if (v(s.parenL)) ze()
      else uo()
    } else if (v(s.dot)) ((u.tokens[u.tokens.length - 1].subscriptStartIndex = e), uo())
    else if (v(s.bracketL))
      ((u.tokens[u.tokens.length - 1].subscriptStartIndex = e), fe(), S(s.bracketR))
    else if (!t && d(s.parenL))
      if (Mu()) {
        let r = u.snapshot(),
          o = u.tokens.length
        ;(_(), (u.tokens[u.tokens.length - 1].subscriptStartIndex = e))
        let i = fn()
        if (
          ((u.tokens[u.tokens.length - 1].contextId = i),
          ze(),
          (u.tokens[u.tokens.length - 1].contextId = i),
          XR())
        )
          (u.restoreFromSnapshot(r), (n.stop = !0), u.scopeDepth++, vt(), KR(o))
      } else {
        ;(_(), (u.tokens[u.tokens.length - 1].subscriptStartIndex = e))
        let r = fn()
        ;((u.tokens[u.tokens.length - 1].contextId = r),
          ze(),
          (u.tokens[u.tokens.length - 1].contextId = r))
      }
    else if (d(s.backQuote)) io()
    else n.stop = !0
  }
  function Mu() {
    return u.tokens[u.tokens.length - 1].contextualKeyword === m._async && !ke()
  }
  function ze() {
    let e = !0
    while (!v(s.parenR) && !u.error) {
      if (e) e = !1
      else if ((S(s.comma), v(s.parenR))) break
      Sg(!1)
    }
  }
  function XR() {
    return d(s.colon) || d(s.arrow)
  }
  function KR(e) {
    if (V) fg()
    else if (G) Ag()
    ;(S(s.arrow), Vn(e))
  }
  function Wu() {
    let e = u.tokens.length
    ;(Ve(), Uu(e, !0))
  }
  function Ve() {
    if (v(s.modulo)) return (N(), !1)
    if (d(s.jsxText) || d(s.jsxEmptyText)) return (Wt(), !1)
    else if (d(s.lessThan) && Bn) return ((u.type = s.jsxTagStart), Hu(), _(), !1)
    let e = u.potentialArrowAt === u.start
    switch (u.type) {
      case s.slash:
      case s.assign:
        Xm()
      case s._super:
      case s._this:
      case s.regexp:
      case s.num:
      case s.bigint:
      case s.decimal:
      case s.string:
      case s._null:
      case s._true:
      case s._false:
        return (_(), !1)
      case s._import:
        if ((_(), d(s.dot))) ((u.tokens[u.tokens.length - 1].type = s.name), _(), N())
        return !1
      case s.name: {
        let t = u.tokens.length,
          n = u.start,
          r = u.contextualKeyword
        if ((N(), r === m._await)) return (oS(), !1)
        else if (r === m._async && d(s._function) && !ke()) return (_(), wt(n, !1), !1)
        else if (e && r === m._async && !ke() && d(s.name))
          return (u.scopeDepth++, Ge(!1), S(s.arrow), Vn(t), !0)
        else if (d(s._do) && !ke()) return (_(), _t(), !1)
        if (e && !ke() && d(s.arrow)) return (u.scopeDepth++, to(!1), S(s.arrow), Vn(t), !0)
        return ((u.tokens[u.tokens.length - 1].identifierRole = O.Access), !1)
      }
      case s._do:
        return (_(), _t(), !1)
      case s.parenL: {
        let t = vg(e)
        return t
      }
      case s.bracketL:
        return (_(), Rg(s.bracketR, !0), !1)
      case s.braceL:
        return (jr(!1, !1), !1)
      case s._function:
        return (QR(), !1)
      case s.at:
        fo()
      case s._class:
        return (Rt(!1), !1)
      case s._new:
        return (ZR(), !1)
      case s.backQuote:
        return (io(), !1)
      case s.doubleColon:
        return (_(), Wu(), !1)
      case s.hash: {
        let t = ou()
        if (kt[t] || t === k.backslash) uo()
        else _()
        return !1
      }
      default:
        return (D(), !1)
    }
  }
  function uo() {
    ;(v(s.hash), N())
  }
  function QR() {
    let e = u.start
    if ((N(), v(s.dot))) N()
    wt(e, !1)
  }
  function Wt() {
    _()
  }
  function Ur() {
    ;(S(s.parenL), fe(), S(s.parenR))
  }
  function vg(e) {
    let t = u.snapshot(),
      n = u.tokens.length
    S(s.parenL)
    let r = !0
    while (!d(s.parenR) && !u.error) {
      if (r) r = !1
      else if ((S(s.comma), d(s.parenR))) break
      if (d(s.ellipsis)) {
        ;(Eu(!1), Ju())
        break
      } else pe(!1, !0)
    }
    if ((S(s.parenR), e && YR())) {
      if (lo()) {
        if ((u.restoreFromSnapshot(t), u.scopeDepth++, vt(), lo(), Vn(n), u.error))
          return (u.restoreFromSnapshot(t), vg(!1), !1)
        return !0
      }
    }
    return !1
  }
  function YR() {
    return d(s.colon) || !ke()
  }
  function lo() {
    if (V) return hg()
    else if (G) return Cg()
    else return v(s.arrow)
  }
  function Ju() {
    if (V || G) bg()
  }
  function ZR() {
    if ((S(s._new), v(s.dot))) {
      N()
      return
    }
    if ((eS(), G)) Eg()
    if (v(s.parenL)) Rg(s.parenR)
  }
  function eS() {
    ;(Wu(), v(s.questionDot))
  }
  function io() {
    ;(tt(), tt())
    while (!d(s.backQuote) && !u.error) (S(s.dollarBraceL), fe(), tt(), tt())
    _()
  }
  function jr(e, t) {
    let n = fn(),
      r = !0
    ;(_(), (u.tokens[u.tokens.length - 1].contextId = n))
    while (!v(s.braceR) && !u.error) {
      if (r) r = !1
      else if ((S(s.comma), v(s.braceR))) break
      let o = !1
      if (d(s.ellipsis)) {
        let i = u.tokens.length
        if ((Tu(), e)) {
          if (u.tokens.length === i + 2) to(t)
          if (v(s.braceR)) break
        }
        continue
      }
      if (!e) o = v(s.star)
      if (!e && C(m._async)) {
        if (o) D()
        if ((N(), d(s.colon) || d(s.parenL) || d(s.braceR) || d(s.eq) || d(s.comma)));
        else {
          if (d(s.star)) (_(), (o = !0))
          hn(n)
        }
      } else hn(n)
      sS(e, t, n)
    }
    u.tokens[u.tokens.length - 1].contextId = n
  }
  function tS(e) {
    return (
      !e && (d(s.string) || d(s.num) || d(s.bracketL) || d(s.name) || !!(u.type & s.IS_KEYWORD))
    )
  }
  function nS(e, t) {
    let n = u.start
    if (d(s.parenL)) {
      if (e) D()
      return (co(n, !1), !0)
    }
    if (tS(e)) return (hn(t), co(n, !1), !0)
    return !1
  }
  function rS(e, t) {
    if (v(s.colon)) {
      if (e) Nr(t)
      else pe(!1)
      return
    }
    let n
    if (e)
      if (u.scopeDepth === 0) n = O.ObjectShorthandTopLevelDeclaration
      else if (t) n = O.ObjectShorthandBlockScopedDeclaration
      else n = O.ObjectShorthandFunctionScopedDeclaration
    else n = O.ObjectShorthand
    ;((u.tokens[u.tokens.length - 1].identifierRole = n), Nr(t, !0))
  }
  function sS(e, t, n) {
    if (V) lg()
    else if (G) Ig()
    if (!nS(e, n)) rS(e, t)
  }
  function hn(e) {
    if (G) po()
    if (v(s.bracketL))
      ((u.tokens[u.tokens.length - 1].contextId = e),
        pe(),
        S(s.bracketR),
        (u.tokens[u.tokens.length - 1].contextId = e))
    else {
      if (d(s.num) || d(s.string) || d(s.bigint) || d(s.decimal)) Ve()
      else uo()
      ;((u.tokens[u.tokens.length - 1].identifierRole = O.ObjectKey),
        (u.tokens[u.tokens.length - 1].contextId = e))
    }
  }
  function co(e, t) {
    let n = fn()
    u.scopeDepth++
    let r = u.tokens.length
    ;(vt(t, n), Gu(e, n))
    let i = u.tokens.length
    ;(u.scopes.push(new Be(r, i, !0)), u.scopeDepth--)
  }
  function Vn(e) {
    mn(!0)
    let t = u.tokens.length
    ;(u.scopes.push(new Be(e, t, !0)), u.scopeDepth--)
  }
  function Gu(e, t = 0) {
    if (V) Yy(e, t)
    else if (G) _g(t)
    else mn(!1, t)
  }
  function mn(e, t = 0) {
    if (e && !d(s.braceL)) pe()
    else _t(!0, t)
  }
  function Rg(e, t = !1) {
    let n = !0
    while (!v(e) && !u.error) {
      if (n) n = !1
      else if ((S(s.comma), v(e))) break
      Sg(t)
    }
  }
  function Sg(e) {
    if (e && d(s.comma));
    else if (d(s.ellipsis)) (Tu(), Ju())
    else if (d(s.question)) _()
    else pe(!1, !0)
  }
  function N() {
    ;(_(), (u.tokens[u.tokens.length - 1].type = s.name))
  }
  function oS() {
    qn()
  }
  function iS() {
    if ((_(), !d(s.semi) && !ke())) (v(s.star), pe())
  }
  function aS() {
    ;(oe(m._module), S(s.braceL), $n(s.braceR))
  }
  function uS(e) {
    return (e.type === s.name || !!(e.type & s.IS_KEYWORD)) && e.contextualKeyword !== m._from
  }
  function st(e) {
    let t = F(0)
    ;(S(e || s.colon), Ie(), M(t))
  }
  function Bg() {
    if ((S(s.modulo), oe(m._checks), v(s.parenL))) (fe(), S(s.parenR))
  }
  function Ku() {
    let e = F(0)
    if ((S(s.colon), d(s.modulo))) Bg()
    else if ((Ie(), d(s.modulo))) Bg()
    M(e)
  }
  function lS() {
    ;(_(), Qu(!0))
  }
  function cS() {
    if ((_(), N(), d(s.lessThan))) We()
    ;(S(s.parenL), Xu(), S(s.parenR), Ku(), ne())
  }
  function zu() {
    if (d(s._class)) lS()
    else if (d(s._function)) cS()
    else if (d(s._var)) pS()
    else if (le(m._module))
      if (v(s.dot)) hS()
      else fS()
    else if (C(m._type)) mS()
    else if (C(m._opaque)) yS()
    else if (C(m._interface)) gS()
    else if (d(s._export)) dS()
    else D()
  }
  function pS() {
    ;(_(), Fg(), ne())
  }
  function fS() {
    if (d(s.string)) Ve()
    else N()
    S(s.braceL)
    while (!d(s.braceR) && !u.error)
      if (d(s._import)) (_(), sl())
      else D()
    S(s.braceR)
  }
  function dS() {
    if ((S(s._export), v(s._default)))
      if (d(s._function) || d(s._class)) zu()
      else (Ie(), ne())
    else if (d(s._var) || d(s._function) || d(s._class) || C(m._opaque)) zu()
    else if (d(s.star) || d(s.braceL) || C(m._interface) || C(m._type) || C(m._opaque)) rl()
    else D()
  }
  function hS() {
    ;(oe(m._exports), St(), ne())
  }
  function mS() {
    ;(_(), Zu())
  }
  function yS() {
    ;(_(), el(!0))
  }
  function gS() {
    ;(_(), Qu())
  }
  function Qu(e = !1) {
    if ((ko(), d(s.lessThan))) We()
    if (v(s._extends))
      do ho()
      while (!e && v(s.comma))
    if (C(m._mixins)) {
      _()
      do ho()
      while (v(s.comma))
    }
    if (C(m._implements)) {
      _()
      do ho()
      while (v(s.comma))
    }
    mo(e, !1, e)
  }
  function ho() {
    if ((Lg(!1), d(s.lessThan))) yn()
  }
  function Yu() {
    Qu()
  }
  function ko() {
    N()
  }
  function Zu() {
    if ((ko(), d(s.lessThan))) We()
    ;(st(s.eq), ne())
  }
  function el(e) {
    if ((oe(m._type), ko(), d(s.lessThan))) We()
    if (d(s.colon)) st(s.colon)
    if (!e) st(s.eq)
    ne()
  }
  function kS() {
    if ((po(), Fg(), v(s.eq))) Ie()
  }
  function We() {
    let e = F(0)
    if (d(s.lessThan) || d(s.typeParameterStart)) _()
    else D()
    do if ((kS(), !d(s.greaterThan))) S(s.comma)
    while (!d(s.greaterThan) && !u.error)
    ;(S(s.greaterThan), M(e))
  }
  function yn() {
    let e = F(0)
    S(s.lessThan)
    while (!d(s.greaterThan) && !u.error) if ((Ie(), !d(s.greaterThan))) S(s.comma)
    ;(S(s.greaterThan), M(e))
  }
  function xS() {
    if ((oe(m._interface), v(s._extends)))
      do ho()
      while (v(s.comma))
    mo(!1, !1, !1)
  }
  function tl() {
    if (d(s.num) || d(s.string)) Ve()
    else N()
  }
  function bS() {
    if (re() === s.colon) (tl(), st())
    else Ie()
    ;(S(s.bracketR), st())
  }
  function wS() {
    if ((tl(), S(s.bracketR), S(s.bracketR), d(s.lessThan) || d(s.parenL))) nl()
    else (v(s.question), st())
  }
  function nl() {
    if (d(s.lessThan)) We()
    S(s.parenL)
    while (!d(s.parenR) && !d(s.ellipsis) && !u.error) if ((yo(), !d(s.parenR))) S(s.comma)
    if (v(s.ellipsis)) yo()
    ;(S(s.parenR), st())
  }
  function vS() {
    nl()
  }
  function mo(e, t, n) {
    let r
    if (t && d(s.braceBarL)) (S(s.braceBarL), (r = s.braceBarR))
    else (S(s.braceL), (r = s.braceR))
    while (!d(r) && !u.error) {
      if (n && C(m._proto)) {
        let o = re()
        if (o !== s.colon && o !== s.question) (_(), (e = !1))
      }
      if (e && C(m._static)) {
        let o = re()
        if (o !== s.colon && o !== s.question) _()
      }
      if ((po(), v(s.bracketL)))
        if (v(s.bracketL)) wS()
        else bS()
      else if (d(s.parenL) || d(s.lessThan)) vS()
      else {
        if (C(m._get) || C(m._set)) {
          let o = re()
          if (o === s.name || o === s.string || o === s.num) _()
        }
        RS()
      }
      SS()
    }
    S(r)
  }
  function RS() {
    if (d(s.ellipsis)) {
      if ((S(s.ellipsis), !v(s.comma))) v(s.semi)
      if (d(s.braceR)) return
      Ie()
    } else if ((tl(), d(s.lessThan) || d(s.parenL))) nl()
    else (v(s.question), st())
  }
  function SS() {
    if (!v(s.semi) && !v(s.comma) && !d(s.braceR) && !d(s.braceBarR)) D()
  }
  function Lg(e) {
    if (!e) N()
    while (v(s.dot)) N()
  }
  function _S() {
    if ((Lg(!0), d(s.lessThan))) yn()
  }
  function TS() {
    ;(S(s._typeof), Mg())
  }
  function ES() {
    S(s.bracketL)
    while (u.pos < E.length && !d(s.bracketR)) {
      if ((Ie(), d(s.bracketR))) break
      S(s.comma)
    }
    S(s.bracketR)
  }
  function yo() {
    let e = re()
    if (e === s.colon || e === s.question) (N(), v(s.question), st())
    else Ie()
  }
  function Xu() {
    while (!d(s.parenR) && !d(s.ellipsis) && !u.error) if ((yo(), !d(s.parenR))) S(s.comma)
    if (v(s.ellipsis)) yo()
  }
  function Mg() {
    let e = !1,
      t = u.noAnonFunctionType
    switch (u.type) {
      case s.name: {
        if (C(m._interface)) {
          xS()
          return
        }
        ;(N(), _S())
        return
      }
      case s.braceL:
        mo(!1, !1, !1)
        return
      case s.braceBarL:
        mo(!1, !0, !1)
        return
      case s.bracketL:
        ES()
        return
      case s.lessThan:
        ;(We(), S(s.parenL), Xu(), S(s.parenR), S(s.arrow), Ie())
        return
      case s.parenL:
        if ((_(), !d(s.parenR) && !d(s.ellipsis)))
          if (d(s.name)) {
            let n = re()
            e = n !== s.question && n !== s.colon
          } else e = !0
        if (e)
          if (
            ((u.noAnonFunctionType = !1),
            Ie(),
            (u.noAnonFunctionType = t),
            u.noAnonFunctionType || !(d(s.comma) || (d(s.parenR) && re() === s.arrow)))
          ) {
            S(s.parenR)
            return
          } else v(s.comma)
        ;(Xu(), S(s.parenR), S(s.arrow), Ie())
        return
      case s.minus:
        ;(_(), Wt())
        return
      case s.string:
      case s.num:
      case s._true:
      case s._false:
      case s._null:
      case s._this:
      case s._void:
      case s.star:
        _()
        return
      default:
        if (u.type === s._typeof) {
          TS()
          return
        } else if (u.type & s.IS_KEYWORD) {
          ;(_(), (u.tokens[u.tokens.length - 1].type = s.name))
          return
        }
    }
    D()
  }
  function IS() {
    Mg()
    while (!ke() && (d(s.bracketL) || d(s.questionDot)))
      if ((v(s.questionDot), S(s.bracketL), v(s.bracketR)));
      else (Ie(), S(s.bracketR))
  }
  function jg() {
    if (v(s.question)) jg()
    else IS()
  }
  function Ng() {
    if ((jg(), !u.noAnonFunctionType && v(s.arrow))) Ie()
  }
  function Dg() {
    ;(v(s.bitwiseAND), Ng())
    while (v(s.bitwiseAND)) Ng()
  }
  function AS() {
    ;(v(s.bitwiseOR), Dg())
    while (v(s.bitwiseOR)) Dg()
  }
  function Ie() {
    AS()
  }
  function St() {
    st()
  }
  function Fg() {
    if ((N(), d(s.colon))) St()
  }
  function po() {
    if (d(s.plus) || d(s.minus)) (_(), (u.tokens[u.tokens.length - 1].isType = !0))
  }
  function _g(e) {
    if (d(s.colon)) Ku()
    mn(!1, e)
  }
  function Tg(e, t, n) {
    if (d(s.questionDot) && re() === s.lessThan) {
      if (t) {
        n.stop = !0
        return
      }
      ;(_(), yn(), S(s.parenL), ze())
      return
    } else if (!t && d(s.lessThan)) {
      let r = u.snapshot()
      if ((yn(), S(s.parenL), ze(), u.error)) u.restoreFromSnapshot(r)
      else return
    }
    qr(e, t, n)
  }
  function Eg() {
    if (d(s.lessThan)) {
      let e = u.snapshot()
      if ((yn(), u.error)) u.restoreFromSnapshot(e)
    }
  }
  function Hg() {
    if (d(s.name) && u.contextualKeyword === m._interface) {
      let e = F(0)
      return (_(), Yu(), M(e), !0)
    } else if (C(m._enum)) return (Zg(), !0)
    return !1
  }
  function qg() {
    if (C(m._enum)) return (Zg(), !0)
    return !1
  }
  function $g(e) {
    if (e === m._declare) {
      if (d(s._class) || d(s.name) || d(s._function) || d(s._var) || d(s._export)) {
        let t = F(1)
        ;(zu(), M(t))
      }
    } else if (d(s.name)) {
      if (e === m._interface) {
        let t = F(1)
        ;(Yu(), M(t))
      } else if (e === m._type) {
        let t = F(1)
        ;(Zu(), M(t))
      } else if (e === m._opaque) {
        let t = F(1)
        ;(el(!1), M(t))
      }
    }
    ne()
  }
  function Ug() {
    return C(m._type) || C(m._interface) || C(m._opaque) || C(m._enum)
  }
  function Vg() {
    return (
      d(s.name) &&
      (u.contextualKeyword === m._type ||
        u.contextualKeyword === m._interface ||
        u.contextualKeyword === m._opaque ||
        u.contextualKeyword === m._enum)
    )
  }
  function Wg() {
    if (C(m._type)) {
      let e = F(1)
      if ((_(), d(s.braceL))) (xo(), Wn())
      else Zu()
      M(e)
    } else if (C(m._opaque)) {
      let e = F(1)
      ;(_(), el(!1), M(e))
    } else if (C(m._interface)) {
      let e = F(1)
      ;(_(), Yu(), M(e))
    } else Se(!0)
  }
  function Jg() {
    return d(s.star) || (C(m._type) && re() === s.star)
  }
  function Gg() {
    if (le(m._type)) {
      let e = F(2)
      ;(go(), M(e))
    } else go()
  }
  function zg(e) {
    if (e && d(s.lessThan)) yn()
    if (C(m._implements)) {
      let t = F(0)
      ;(_(), (u.tokens[u.tokens.length - 1].type = s._implements))
      do if ((ko(), d(s.lessThan))) yn()
      while (v(s.comma))
      M(t)
    }
  }
  function Ig() {
    if (d(s.lessThan)) {
      if ((We(), !d(s.parenL))) D()
    }
  }
  function My() {
    let e = F(0)
    if ((v(s.question), d(s.colon))) St()
    M(e)
  }
  function Xg() {
    if (d(s._typeof) || C(m._type)) {
      let e = gt()
      if (uS(e) || e.type === s.braceL || e.type === s.star) _()
    }
  }
  function Kg() {
    let e = u.contextualKeyword === m._type || u.type === s._typeof
    if (e) _()
    else N()
    if (C(m._as) && !Nn(m._as))
      if ((N(), e && !d(s.name) && !(u.type & s.IS_KEYWORD)));
      else N()
    else {
      if (e && (d(s.name) || !!(u.type & s.IS_KEYWORD))) N()
      if (le(m._as)) N()
    }
  }
  function Qg() {
    if (d(s.lessThan)) {
      let e = F(0)
      ;(We(), M(e))
    }
  }
  function Yg() {
    if (d(s.colon)) St()
  }
  function Ag() {
    if (d(s.colon)) {
      let e = u.noAnonFunctionType
      ;((u.noAnonFunctionType = !0), St(), (u.noAnonFunctionType = e))
    }
  }
  function Pg(e, t) {
    if (d(s.lessThan)) {
      let n = u.snapshot(),
        r = Ue(e, t)
      if (u.error) (u.restoreFromSnapshot(n), (u.type = s.typeParameterStart))
      else return r
      let o = F(0)
      if ((We(), M(o), (r = Ue(e, t)), r)) return !0
      D()
    }
    return Ue(e, t)
  }
  function Cg() {
    if (d(s.colon)) {
      let e = F(0),
        t = u.snapshot(),
        n = u.noAnonFunctionType
      if (((u.noAnonFunctionType = !0), Ku(), (u.noAnonFunctionType = n), ke())) D()
      if (!d(s.arrow)) D()
      if (u.error) u.restoreFromSnapshot(t)
      M(e)
    }
    return v(s.arrow)
  }
  function Og(e, t = !1) {
    if (u.tokens[u.tokens.length - 1].contextualKeyword === m._async && d(s.lessThan)) {
      let n = u.snapshot()
      if (PS() && !u.error) return
      u.restoreFromSnapshot(n)
    }
    Vu(e, t)
  }
  function PS() {
    u.scopeDepth++
    let e = u.tokens.length
    if ((vt(), !lo())) return !1
    return (Vn(e), !0)
  }
  function Zg() {
    ;(oe(m._enum), (u.tokens[u.tokens.length - 1].type = s._enum), N(), CS())
  }
  function CS() {
    if (le(m._of)) _()
    ;(S(s.braceL), OS(), S(s.braceR))
  }
  function OS() {
    while (!d(s.braceR) && !u.error) {
      if (v(s.ellipsis)) break
      if ((BS(), !d(s.braceR))) S(s.comma)
    }
  }
  function BS() {
    if ((N(), v(s.eq))) _()
  }
  function rk() {
    if (($n(s.eof), u.scopes.push(new Be(0, u.tokens.length, !0)), u.scopeDepth !== 0))
      throw Error(`Invalid scope depth at end of file: ${u.scopeDepth}`)
    return new il(u.tokens, u.scopes)
  }
  function Se(e) {
    if (G) {
      if (Hg()) return
    }
    if (d(s.at)) fo()
    NS(e)
  }
  function NS(e) {
    if (V) {
      if (sg()) return
    }
    let t = u.type
    switch (t) {
      case s._break:
      case s._continue:
        LS()
        return
      case s._debugger:
        MS()
        return
      case s._do:
        jS()
        return
      case s._for:
        FS()
        return
      case s._function:
        if (re() === s.dot) break
        if (!e) D()
        $S()
        return
      case s._class:
        if (!e) D()
        Rt(!0)
        return
      case s._if:
        US()
        return
      case s._return:
        VS()
        return
      case s._switch:
        WS()
        return
      case s._throw:
        JS()
        return
      case s._try:
        zS()
        return
      case s._let:
      case s._const:
        if (!e) D()
      case s._var:
        $r(t !== s._var)
        return
      case s._while:
        XS()
        return
      case s.braceL:
        _t()
        return
      case s.semi:
        KS()
        return
      case s._export:
      case s._import: {
        let o = re()
        if (o === s.parenL || o === s.dot) break
        if ((_(), t === s._import)) sl()
        else rl()
        return
      }
      case s.name:
        if (u.contextualKeyword === m._async) {
          let o = u.start,
            i = u.snapshot()
          if ((_(), d(s._function) && !ke())) {
            ;(S(s._function), wt(o, !0))
            return
          } else u.restoreFromSnapshot(i)
        } else if (u.contextualKeyword === m._using && !Vs() && re() === s.name) {
          $r(!0)
          return
        } else if (sk()) {
          ;(oe(m._await), $r(!0))
          return
        }
      default:
        break
    }
    let n = u.tokens.length
    fe()
    let r = null
    if (u.tokens.length === n + 1) {
      let o = u.tokens[u.tokens.length - 1]
      if (o.type === s.name) r = o.contextualKeyword
    }
    if (r == null) {
      ne()
      return
    }
    if (v(s.colon)) QS()
    else YS(r)
  }
  function sk() {
    if (!C(m._await)) return !1
    let e = u.snapshot()
    if ((_(), !C(m._using) || ye())) return (u.restoreFromSnapshot(e), !1)
    if ((_(), !d(s.name) || ye())) return (u.restoreFromSnapshot(e), !1)
    return (u.restoreFromSnapshot(e), !0)
  }
  function fo() {
    while (d(s.at)) ok()
  }
  function ok() {
    if ((_(), v(s.parenL))) (fe(), S(s.parenR))
    else {
      N()
      while (v(s.dot)) N()
      DS()
    }
  }
  function DS() {
    if (V) mg()
    else ju()
  }
  function ju() {
    if (v(s.parenL)) ze()
  }
  function LS() {
    if ((_(), !$e())) (N(), ne())
  }
  function MS() {
    ;(_(), ne())
  }
  function jS() {
    ;(_(), Se(!1), S(s._while), Ur(), v(s.semi))
  }
  function FS() {
    u.scopeDepth++
    let e = u.tokens.length
    qS()
    let t = u.tokens.length
    ;(u.scopes.push(new Be(e, t, !1)), u.scopeDepth--)
  }
  function HS() {
    if (!C(m._using)) return !1
    if (Nn(m._of)) return !1
    return !0
  }
  function qS() {
    _()
    let e = !1
    if (C(m._await)) ((e = !0), _())
    if ((S(s.parenL), d(s.semi))) {
      if (e) D()
      ol()
      return
    }
    let t = sk()
    if (t || d(s._var) || d(s._let) || d(s._const) || HS()) {
      if (t) oe(m._await)
      if ((_(), ik(!0, u.type !== s._var), d(s._in) || C(m._of))) {
        ek(e)
        return
      }
      ol()
      return
    }
    if ((fe(!0), d(s._in) || C(m._of))) {
      ek(e)
      return
    }
    if (e) D()
    ol()
  }
  function $S() {
    let e = u.start
    ;(_(), wt(e, !0))
  }
  function US() {
    if ((_(), Ur(), Se(!1), v(s._else))) Se(!1)
  }
  function VS() {
    if ((_(), !$e())) (fe(), ne())
  }
  function WS() {
    ;(_(), Ur(), u.scopeDepth++)
    let e = u.tokens.length
    S(s.braceL)
    while (!d(s.braceR) && !u.error)
      if (d(s._case) || d(s._default)) {
        let n = d(s._case)
        if ((_(), n)) fe()
        S(s.colon)
      } else Se(!0)
    _()
    let t = u.tokens.length
    ;(u.scopes.push(new Be(e, t, !1)), u.scopeDepth--)
  }
  function JS() {
    ;(_(), fe(), ne())
  }
  function GS() {
    if ((Dr(!0), V)) dn()
  }
  function zS() {
    if ((_(), _t(), d(s._catch))) {
      _()
      let e = null
      if (d(s.parenL)) (u.scopeDepth++, (e = u.tokens.length), S(s.parenL), GS(), S(s.parenR))
      if ((_t(), e != null)) {
        let t = u.tokens.length
        ;(u.scopes.push(new Be(e, t, !1)), u.scopeDepth--)
      }
    }
    if (v(s._finally)) _t()
  }
  function $r(e) {
    ;(_(), ik(!1, e), ne())
  }
  function XS() {
    ;(_(), Ur(), Se(!1))
  }
  function KS() {
    _()
  }
  function QS() {
    Se(!0)
  }
  function YS(e) {
    if (V) ig(e)
    else if (G) $g(e)
    else ne()
  }
  function _t(e = !1, t = 0) {
    let n = u.tokens.length
    if ((u.scopeDepth++, S(s.braceL), t)) u.tokens[u.tokens.length - 1].contextId = t
    if (($n(s.braceR), t)) u.tokens[u.tokens.length - 1].contextId = t
    let r = u.tokens.length
    ;(u.scopes.push(new Be(n, r, e)), u.scopeDepth--)
  }
  function $n(e) {
    while (!v(e) && !u.error) Se(!0)
  }
  function ol() {
    if ((S(s.semi), !d(s.semi))) fe()
    if ((S(s.semi), !d(s.parenR))) fe()
    ;(S(s.parenR), Se(!1))
  }
  function ek(e) {
    if (e) le(m._of)
    else _()
    ;(fe(), S(s.parenR), Se(!1))
  }
  function ik(e, t) {
    while (!0) {
      if ((ZS(t), v(s.eq))) {
        let n = u.tokens.length - 1
        ;(pe(e), (u.tokens[n].rhsEndIndex = u.tokens.length))
      }
      if (!v(s.comma)) break
    }
  }
  function ZS(e) {
    if ((Dr(e), V)) pg()
    else if (G) Yg()
  }
  function wt(e, t, n = !1) {
    if (d(s.star)) _()
    if (t && !n && !d(s.name) && !d(s._yield)) D()
    let r = null
    if (d(s.name)) {
      if (!t) ((r = u.tokens.length), u.scopeDepth++)
      Ge(!1)
    }
    let o = u.tokens.length
    ;(u.scopeDepth++, vt(), Gu(e))
    let i = u.tokens.length
    if ((u.scopes.push(new Be(o, i, !0)), u.scopeDepth--, r !== null))
      (u.scopes.push(new Be(r, i, !0)), u.scopeDepth--)
  }
  function vt(e = !1, t = 0) {
    if (V) cg()
    else if (G) Qg()
    if ((S(s.parenL), t)) u.tokens[u.tokens.length - 1].contextId = t
    if ((Lr(s.parenR, !1, !1, e, t), t)) u.tokens[u.tokens.length - 1].contextId = t
  }
  function Rt(e, t = !1) {
    let n = fn()
    ;(_(),
      (u.tokens[u.tokens.length - 1].contextId = n),
      (u.tokens[u.tokens.length - 1].isExpression = !e))
    let r = null
    if (!e) ((r = u.tokens.length), u.scopeDepth++)
    ;(r_(e, t), s_())
    let o = u.tokens.length
    if ((e_(n), u.error)) return
    if (((u.tokens[o].contextId = n), (u.tokens[u.tokens.length - 1].contextId = n), r !== null)) {
      let i = u.tokens.length
      ;(u.scopes.push(new Be(r, i, !1)), u.scopeDepth--)
    }
  }
  function ak() {
    return d(s.eq) || d(s.semi) || d(s.braceR) || d(s.bang) || d(s.colon)
  }
  function uk() {
    return d(s.parenL) || d(s.lessThan)
  }
  function e_(e) {
    S(s.braceL)
    while (!v(s.braceR) && !u.error) {
      if (v(s.semi)) continue
      if (d(s.at)) {
        ok()
        continue
      }
      let t = u.start
      t_(t, e)
    }
  }
  function t_(e, t) {
    if (V) Mr([m._declare, m._public, m._protected, m._private, m._override])
    let n = !1
    if (d(s.name) && u.contextualKeyword === m._static) {
      if ((N(), uk())) {
        Wr(e, !1)
        return
      } else if (ak()) {
        bo()
        return
      }
      if (((u.tokens[u.tokens.length - 1].type = s._static), (n = !0), d(s.braceL))) {
        ;((u.tokens[u.tokens.length - 1].contextId = t), _t())
        return
      }
    }
    n_(e, n, t)
  }
  function n_(e, t, n) {
    if (V) {
      if (og(t)) return
    }
    if (v(s.star)) {
      ;(Vr(n), Wr(e, !1))
      return
    }
    Vr(n)
    let r = !1,
      o = u.tokens[u.tokens.length - 1]
    if (o.contextualKeyword === m._constructor) r = !0
    if ((tk(), uk())) Wr(e, r)
    else if (ak()) bo()
    else if (o.contextualKeyword === m._async && !$e()) {
      if (((u.tokens[u.tokens.length - 1].type = s._async), d(s.star))) _()
      ;(Vr(n), tk(), Wr(e, !1))
    } else if (
      (o.contextualKeyword === m._get || o.contextualKeyword === m._set) &&
      !($e() && d(s.star))
    ) {
      if (o.contextualKeyword === m._get) u.tokens[u.tokens.length - 1].type = s._get
      else u.tokens[u.tokens.length - 1].type = s._set
      ;(Vr(n), Wr(e, !1))
    } else if (o.contextualKeyword === m._accessor && !$e()) (Vr(n), bo())
    else if ($e()) bo()
    else D()
  }
  function Wr(e, t) {
    if (V) Jt()
    else if (G) {
      if (d(s.lessThan)) We()
    }
    co(e, t)
  }
  function Vr(e) {
    hn(e)
  }
  function tk() {
    if (V) {
      let e = F(0)
      ;(v(s.question), M(e))
    }
  }
  function bo() {
    if (V) (Gs(s.bang), dn())
    else if (G) {
      if (d(s.colon)) St()
    }
    if (d(s.eq)) {
      let e = u.tokens.length
      ;(_(), pe(), (u.tokens[e].rhsEndIndex = u.tokens.length))
    }
    ne()
  }
  function r_(e, t = !1) {
    if (V && (!e || t) && C(m._implements)) return
    if (d(s.name)) Ge(!0)
    if (V) Jt()
    else if (G) {
      if (d(s.lessThan)) We()
    }
  }
  function s_() {
    let e = !1
    if (v(s._extends)) ($u(), (e = !0))
    else e = !1
    if (V) ug(e)
    else if (G) zg(e)
  }
  function rl() {
    let e = u.tokens.length - 1
    if (V) {
      if (eg()) return
    }
    if (u_()) l_()
    else if (a_()) {
      if ((N(), d(s.comma) && re() === s.star)) (S(s.comma), S(s.star), oe(m._as), N())
      else lk()
      Wn()
    } else if (v(s._default)) o_()
    else if (p_()) i_()
    else (xo(), Wn())
    u.tokens[e].rhsEndIndex = u.tokens.length
  }
  function o_() {
    if (V) {
      if (rg()) return
    }
    if (G) {
      if (qg()) return
    }
    let e = u.start
    if (v(s._function)) wt(e, !0, !0)
    else if (C(m._async) && re() === s._function) (le(m._async), v(s._function), wt(e, !0, !0))
    else if (d(s._class)) Rt(!0, !0)
    else if (d(s.at)) (fo(), Rt(!0, !0))
    else (pe(), ne())
  }
  function i_() {
    if (V) ag()
    else if (G) Wg()
    else Se(!0)
  }
  function a_() {
    if (V && Lu()) return !1
    else if (G && Vg()) return !1
    if (d(s.name)) return u.contextualKeyword !== m._async
    if (!d(s._default)) return !1
    let e = Er(),
      t = gt(),
      n = t.type === s.name && t.contextualKeyword === m._from
    if (t.type === s.comma) return !0
    if (n) {
      let r = E.charCodeAt(su(e + 4))
      return r === k.quotationMark || r === k.apostrophe
    }
    return !1
  }
  function lk() {
    if (v(s.comma)) xo()
  }
  function Wn() {
    if (le(m._from)) (Ve(), ck())
    ne()
  }
  function u_() {
    if (G) return Jg()
    else return d(s.star)
  }
  function l_() {
    if (G) Gg()
    else go()
  }
  function go() {
    if ((S(s.star), C(m._as))) c_()
    else Wn()
  }
  function c_() {
    ;(_(), (u.tokens[u.tokens.length - 1].type = s._as), N(), lk(), Wn())
  }
  function p_() {
    return (
      (V && Lu()) ||
      (G && Ug()) ||
      u.type === s._var ||
      u.type === s._const ||
      u.type === s._let ||
      u.type === s._function ||
      u.type === s._class ||
      C(m._async) ||
      d(s.at)
    )
  }
  function xo() {
    let e = !0
    S(s.braceL)
    while (!v(s.braceR) && !u.error) {
      if (e) e = !1
      else if ((S(s.comma), v(s.braceR))) break
      f_()
    }
  }
  function f_() {
    if (V) {
      ng()
      return
    }
    if ((N(), (u.tokens[u.tokens.length - 1].identifierRole = O.ExportAccess), le(m._as))) N()
  }
  function d_() {
    let e = u.snapshot()
    if ((oe(m._module), le(m._from)))
      if (C(m._from)) return (u.restoreFromSnapshot(e), !0)
      else return (u.restoreFromSnapshot(e), !1)
    else if (d(s.comma)) return (u.restoreFromSnapshot(e), !1)
    else return (u.restoreFromSnapshot(e), !0)
  }
  function h_() {
    if (C(m._module) && d_()) _()
  }
  function sl() {
    if (V && d(s.name) && re() === s.eq) {
      so()
      return
    }
    if (V && C(m._type)) {
      let e = gt()
      if (e.type === s.name && e.contextualKeyword !== m._from) {
        if ((oe(m._type), re() === s.eq)) {
          so()
          return
        }
      } else if (e.type === s.star || e.type === s.braceL) oe(m._type)
    }
    if (d(s.string)) Ve()
    else (h_(), y_(), oe(m._from), Ve())
    ;(ck(), ne())
  }
  function m_() {
    return d(s.name)
  }
  function nk() {
    Mn()
  }
  function y_() {
    if (G) Xg()
    let e = !0
    if (m_()) {
      if ((nk(), !v(s.comma))) return
    }
    if (d(s.star)) {
      ;(_(), oe(m._as), nk())
      return
    }
    S(s.braceL)
    while (!v(s.braceR) && !u.error) {
      if (e) e = !1
      else {
        if (v(s.colon))
          D(
            "ES2015 named imports do not destructure. Use another statement for destructuring after the import.",
          )
        if ((S(s.comma), v(s.braceR))) break
      }
      g_()
    }
  }
  function g_() {
    if (V) {
      tg()
      return
    }
    if (G) {
      Kg()
      return
    }
    if ((Mn(), C(m._as)))
      ((u.tokens[u.tokens.length - 1].identifierRole = O.ImportAccess), _(), Mn())
  }
  function ck() {
    if (d(s._with) || (C(m._assert) && !ye())) (_(), jr(!1, !1))
  }
  function pk() {
    if (u.pos === 0 && E.charCodeAt(0) === k.numberSign && E.charCodeAt(1) === k.exclamationMark)
      au(2)
    return (iu(), rk())
  }
  class il {
    constructor(e, t) {
      ;((this.tokens = e), (this.scopes = t))
    }
  }
  function fk(e, t, n, r) {
    if (r && n) throw Error("Cannot combine flow and typescript plugins.")
    Vm(e, t, n, r)
    let o = pk()
    if (u.error) throw $m(u.error)
    return o
  }
  function al(e) {
    let t = e.currentIndex(),
      n = 0,
      r = e.currentToken()
    do {
      let o = e.tokens[t]
      if (o.isOptionalChainStart) n++
      if (o.isOptionalChainEnd) n--
      if (
        ((n += o.numNullishCoalesceStarts),
        (n -= o.numNullishCoalesceEnds),
        o.contextualKeyword === m._await &&
          o.identifierRole == null &&
          o.scopeDepth === r.scopeDepth)
      )
        return !0
      t += 1
    } while (n > 0 && t < e.tokens.length)
    return !1
  }
  class gn {
    __init() {
      this.resultCode = ""
    }
    __init2() {
      this.resultMappings = Array(this.tokens.length)
    }
    __init3() {
      this.tokenIndex = 0
    }
    constructor(e, t, n, r, o) {
      ;((this.code = e),
        (this.tokens = t),
        (this.isFlowEnabled = n),
        (this.disableESTransforms = r),
        (this.helperManager = o),
        gn.prototype.__init.call(this),
        gn.prototype.__init2.call(this),
        gn.prototype.__init3.call(this))
    }
    snapshot() {
      return { resultCode: this.resultCode, tokenIndex: this.tokenIndex }
    }
    restoreToSnapshot(e) {
      ;((this.resultCode = e.resultCode), (this.tokenIndex = e.tokenIndex))
    }
    dangerouslyGetAndRemoveCodeSinceSnapshot(e) {
      let t = this.resultCode.slice(e.resultCode.length)
      return ((this.resultCode = e.resultCode), t)
    }
    reset() {
      ;((this.resultCode = ""),
        (this.resultMappings = Array(this.tokens.length)),
        (this.tokenIndex = 0))
    }
    matchesContextualAtIndex(e, t) {
      return this.matches1AtIndex(e, s.name) && this.tokens[e].contextualKeyword === t
    }
    identifierNameAtIndex(e) {
      return this.identifierNameForToken(this.tokens[e])
    }
    identifierNameAtRelativeIndex(e) {
      return this.identifierNameForToken(this.tokenAtRelativeIndex(e))
    }
    identifierName() {
      return this.identifierNameForToken(this.currentToken())
    }
    identifierNameForToken(e) {
      return this.code.slice(e.start, e.end)
    }
    rawCodeForToken(e) {
      return this.code.slice(e.start, e.end)
    }
    stringValueAtIndex(e) {
      return this.stringValueForToken(this.tokens[e])
    }
    stringValue() {
      return this.stringValueForToken(this.currentToken())
    }
    stringValueForToken(e) {
      return this.code.slice(e.start + 1, e.end - 1)
    }
    matches1AtIndex(e, t) {
      return this.tokens[e].type === t
    }
    matches2AtIndex(e, t, n) {
      return this.tokens[e].type === t && this.tokens[e + 1].type === n
    }
    matches3AtIndex(e, t, n, r) {
      return (
        this.tokens[e].type === t && this.tokens[e + 1].type === n && this.tokens[e + 2].type === r
      )
    }
    matches1(e) {
      return this.tokens[this.tokenIndex].type === e
    }
    matches2(e, t) {
      return this.tokens[this.tokenIndex].type === e && this.tokens[this.tokenIndex + 1].type === t
    }
    matches3(e, t, n) {
      return (
        this.tokens[this.tokenIndex].type === e &&
        this.tokens[this.tokenIndex + 1].type === t &&
        this.tokens[this.tokenIndex + 2].type === n
      )
    }
    matches4(e, t, n, r) {
      return (
        this.tokens[this.tokenIndex].type === e &&
        this.tokens[this.tokenIndex + 1].type === t &&
        this.tokens[this.tokenIndex + 2].type === n &&
        this.tokens[this.tokenIndex + 3].type === r
      )
    }
    matches5(e, t, n, r, o) {
      return (
        this.tokens[this.tokenIndex].type === e &&
        this.tokens[this.tokenIndex + 1].type === t &&
        this.tokens[this.tokenIndex + 2].type === n &&
        this.tokens[this.tokenIndex + 3].type === r &&
        this.tokens[this.tokenIndex + 4].type === o
      )
    }
    matchesContextual(e) {
      return this.matchesContextualAtIndex(this.tokenIndex, e)
    }
    matchesContextIdAndLabel(e, t) {
      return this.matches1(e) && this.currentToken().contextId === t
    }
    previousWhitespaceAndComments() {
      let e = this.code.slice(
        this.tokenIndex > 0 ? this.tokens[this.tokenIndex - 1].end : 0,
        this.tokenIndex < this.tokens.length
          ? this.tokens[this.tokenIndex].start
          : this.code.length,
      )
      if (this.isFlowEnabled) e = e.replace(/@flow/g, "")
      return e
    }
    replaceToken(e) {
      ;((this.resultCode += this.previousWhitespaceAndComments()),
        this.appendTokenPrefix(),
        (this.resultMappings[this.tokenIndex] = this.resultCode.length),
        (this.resultCode += e),
        this.appendTokenSuffix(),
        this.tokenIndex++)
    }
    replaceTokenTrimmingLeftWhitespace(e) {
      ;((this.resultCode += this.previousWhitespaceAndComments().replace(/[^\r\n]/g, "")),
        this.appendTokenPrefix(),
        (this.resultMappings[this.tokenIndex] = this.resultCode.length),
        (this.resultCode += e),
        this.appendTokenSuffix(),
        this.tokenIndex++)
    }
    removeInitialToken() {
      this.replaceToken("")
    }
    removeToken() {
      this.replaceTokenTrimmingLeftWhitespace("")
    }
    removeBalancedCode() {
      let e = 0
      while (!this.isAtEnd()) {
        if (this.matches1(s.braceL)) e++
        else if (this.matches1(s.braceR)) {
          if (e === 0) return
          e--
        }
        this.removeToken()
      }
    }
    copyExpectedToken(e) {
      if (this.tokens[this.tokenIndex].type !== e) throw Error(`Expected token ${e}`)
      this.copyToken()
    }
    copyToken() {
      ;((this.resultCode += this.previousWhitespaceAndComments()),
        this.appendTokenPrefix(),
        (this.resultMappings[this.tokenIndex] = this.resultCode.length),
        (this.resultCode += this.code.slice(
          this.tokens[this.tokenIndex].start,
          this.tokens[this.tokenIndex].end,
        )),
        this.appendTokenSuffix(),
        this.tokenIndex++)
    }
    copyTokenWithPrefix(e) {
      ;((this.resultCode += this.previousWhitespaceAndComments()),
        this.appendTokenPrefix(),
        (this.resultCode += e),
        (this.resultMappings[this.tokenIndex] = this.resultCode.length),
        (this.resultCode += this.code.slice(
          this.tokens[this.tokenIndex].start,
          this.tokens[this.tokenIndex].end,
        )),
        this.appendTokenSuffix(),
        this.tokenIndex++)
    }
    appendTokenPrefix() {
      let e = this.currentToken()
      if (e.numNullishCoalesceStarts || e.isOptionalChainStart) e.isAsyncOperation = al(this)
      if (this.disableESTransforms) return
      if (e.numNullishCoalesceStarts)
        for (let t = 0; t < e.numNullishCoalesceStarts; t++) {
          if (e.isAsyncOperation)
            ((this.resultCode += "await "),
              (this.resultCode += this.helperManager.getHelperName("asyncNullishCoalesce")))
          else this.resultCode += this.helperManager.getHelperName("nullishCoalesce")
          this.resultCode += "("
        }
      if (e.isOptionalChainStart) {
        if (e.isAsyncOperation) this.resultCode += "await "
        if (this.tokenIndex > 0 && this.tokenAtRelativeIndex(-1).type === s._delete)
          if (e.isAsyncOperation)
            this.resultCode += this.helperManager.getHelperName("asyncOptionalChainDelete")
          else this.resultCode += this.helperManager.getHelperName("optionalChainDelete")
        else if (e.isAsyncOperation)
          this.resultCode += this.helperManager.getHelperName("asyncOptionalChain")
        else this.resultCode += this.helperManager.getHelperName("optionalChain")
        this.resultCode += "(["
      }
    }
    appendTokenSuffix() {
      let e = this.currentToken()
      if (e.isOptionalChainEnd && !this.disableESTransforms) this.resultCode += "])"
      if (e.numNullishCoalesceEnds && !this.disableESTransforms)
        for (let t = 0; t < e.numNullishCoalesceEnds; t++) this.resultCode += "))"
    }
    appendCode(e) {
      this.resultCode += e
    }
    currentToken() {
      return this.tokens[this.tokenIndex]
    }
    currentTokenCode() {
      let e = this.currentToken()
      return this.code.slice(e.start, e.end)
    }
    tokenAtRelativeIndex(e) {
      return this.tokens[this.tokenIndex + e]
    }
    currentIndex() {
      return this.tokenIndex
    }
    nextToken() {
      if (this.tokenIndex === this.tokens.length) throw Error("Unexpectedly reached end of input.")
      this.tokenIndex++
    }
    previousToken() {
      this.tokenIndex--
    }
    finish() {
      if (this.tokenIndex !== this.tokens.length)
        throw Error("Tried to finish processing tokens before reaching the end.")
      return (
        (this.resultCode += this.previousWhitespaceAndComments()),
        { code: this.resultCode, mappings: this.resultMappings }
      )
    }
    isAtEnd() {
      return this.tokenIndex === this.tokens.length
    }
  }
  function ll(e, t, n, r) {
    let o = t.snapshot(),
      i = k_(t),
      a = [],
      l = [],
      c = [],
      p = null,
      f = [],
      h = [],
      y = t.currentToken().contextId
    if (y == null) throw Error("Expected non-null class context ID on class open-brace.")
    t.nextToken()
    while (!t.matchesContextIdAndLabel(s.braceR, y))
      if (t.matchesContextual(m._constructor) && !t.currentToken().isType)
        ({ constructorInitializerStatements: a, constructorInsertPos: p } = dk(t))
      else if (t.matches1(s.semi)) {
        if (!r) h.push({ start: t.currentIndex(), end: t.currentIndex() + 1 })
        t.nextToken()
      } else if (t.currentToken().isType) t.nextToken()
      else {
        let g = t.currentIndex(),
          x = !1,
          w = !1,
          R = !1
        while (wo(t.currentToken())) {
          if (t.matches1(s._static)) x = !0
          if (t.matches1(s.hash)) w = !0
          if (t.matches1(s._declare) || t.matches1(s._abstract)) R = !0
          t.nextToken()
        }
        if (x && t.matches1(s.braceL)) {
          ul(t, y)
          continue
        }
        if (w) {
          ul(t, y)
          continue
        }
        if (t.matchesContextual(m._constructor) && !t.currentToken().isType) {
          ;({ constructorInitializerStatements: a, constructorInsertPos: p } = dk(t))
          continue
        }
        let T = t.currentIndex()
        if ((x_(t), t.matches1(s.lessThan) || t.matches1(s.parenL))) {
          ul(t, y)
          continue
        }
        while (t.currentToken().isType) t.nextToken()
        if (t.matches1(s.eq)) {
          let I = t.currentIndex(),
            H = t.currentToken().rhsEndIndex
          if (H == null) throw Error("Expected rhsEndIndex on class field assignment.")
          t.nextToken()
          while (t.currentIndex() < H) e.processToken()
          let W
          if (x) ((W = n.claimFreeName("__initStatic")), c.push(W))
          else ((W = n.claimFreeName("__init")), l.push(W))
          f.push({ initializerName: W, equalsIndex: I, start: T, end: t.currentIndex() })
        } else if (!r || R) h.push({ start: g, end: t.currentIndex() })
      }
    if ((t.restoreToSnapshot(o), r))
      return {
        headerInfo: i,
        constructorInitializerStatements: a,
        instanceInitializerNames: [],
        staticInitializerNames: [],
        constructorInsertPos: p,
        fields: [],
        rangesToRemove: h,
      }
    else
      return {
        headerInfo: i,
        constructorInitializerStatements: a,
        instanceInitializerNames: l,
        staticInitializerNames: c,
        constructorInsertPos: p,
        fields: f,
        rangesToRemove: h,
      }
  }
  function ul(e, t) {
    e.nextToken()
    while (e.currentToken().contextId !== t) e.nextToken()
    while (wo(e.tokenAtRelativeIndex(-1))) e.previousToken()
  }
  function k_(e) {
    let t = e.currentToken(),
      n = t.contextId
    if (n == null) throw Error("Expected context ID on class token.")
    let r = t.isExpression
    if (r == null) throw Error("Expected isExpression on class token.")
    let o = null,
      i = !1
    if ((e.nextToken(), e.matches1(s.name))) o = e.identifierName()
    while (!e.matchesContextIdAndLabel(s.braceL, n)) {
      if (e.matches1(s._extends) && !e.currentToken().isType) i = !0
      e.nextToken()
    }
    return { isExpression: r, className: o, hasSuperclass: i }
  }
  function dk(e) {
    let t = []
    e.nextToken()
    let n = e.currentToken().contextId
    if (n == null) throw Error("Expected context ID on open-paren starting constructor params.")
    while (!e.matchesContextIdAndLabel(s.parenR, n))
      if (e.currentToken().contextId === n) {
        if ((e.nextToken(), wo(e.currentToken()))) {
          e.nextToken()
          while (wo(e.currentToken())) e.nextToken()
          let i = e.currentToken()
          if (i.type !== s.name)
            throw Error("Expected identifier after access modifiers in constructor arg.")
          let a = e.identifierNameForToken(i)
          t.push(`this.${a} = ${a}`)
        }
      } else e.nextToken()
    e.nextToken()
    while (e.currentToken().isType) e.nextToken()
    let r = e.currentIndex(),
      o = !1
    while (!e.matchesContextIdAndLabel(s.braceR, n)) {
      if (!o && e.matches2(s._super, s.parenL)) {
        e.nextToken()
        let i = e.currentToken().contextId
        if (i == null) throw Error("Expected a context ID on the super call")
        while (!e.matchesContextIdAndLabel(s.parenR, i)) e.nextToken()
        ;((r = e.currentIndex()), (o = !0))
      }
      e.nextToken()
    }
    return (e.nextToken(), { constructorInitializerStatements: t, constructorInsertPos: r })
  }
  function wo(e) {
    return [
      s._async,
      s._get,
      s._set,
      s.plus,
      s.minus,
      s._readonly,
      s._static,
      s._public,
      s._private,
      s._protected,
      s._override,
      s._abstract,
      s.star,
      s._declare,
      s.hash,
    ].includes(e.type)
  }
  function x_(e) {
    if (e.matches1(s.bracketL)) {
      let n = e.currentToken().contextId
      if (n == null) throw Error("Expected class context ID on computed name open bracket.")
      while (!e.matchesContextIdAndLabel(s.bracketR, n)) e.nextToken()
      e.nextToken()
    } else e.nextToken()
  }
  function Jr(e) {
    if (
      (e.removeInitialToken(),
      e.removeToken(),
      e.removeToken(),
      e.removeToken(),
      e.matches1(s.parenL))
    )
      (e.removeToken(), e.removeToken(), e.removeToken())
    else while (e.matches1(s.dot)) (e.removeToken(), e.removeToken())
  }
  var vo = { typeDeclarations: new Set(), valueDeclarations: new Set() }
  function Gr(e) {
    let t = new Set(),
      n = new Set()
    for (let r = 0; r < e.tokens.length; r++) {
      let o = e.tokens[r]
      if (o.type === s.name && Js(o))
        if (o.isType) t.add(e.identifierNameForToken(o))
        else n.add(e.identifierNameForToken(o))
    }
    return { typeDeclarations: t, valueDeclarations: n }
  }
  function zr(e) {
    let t = e.currentIndex()
    while (!e.matches1AtIndex(t, s.braceR)) t++
    return e.matchesContextualAtIndex(t + 1, m._from) && e.matches1AtIndex(t + 2, s.string)
  }
  function Tt(e) {
    if (
      e.matches2(s._with, s.braceL) ||
      (e.matches2(s.name, s.braceL) && e.matchesContextual(m._assert))
    )
      (e.removeToken(), e.removeToken(), e.removeBalancedCode(), e.removeToken())
  }
  function Xr(e, t, n, r) {
    if (!e || t) return !1
    let o = n.currentToken()
    if (o.rhsEndIndex == null) throw Error("Expected non-null rhsEndIndex on export token.")
    let i = o.rhsEndIndex - n.currentIndex()
    if (i !== 3 && !(i === 4 && n.matches1AtIndex(o.rhsEndIndex - 1, s.semi))) return !1
    let a = n.tokenAtRelativeIndex(2)
    if (a.type !== s.name) return !1
    let l = n.identifierNameForToken(a)
    return r.typeDeclarations.has(l) && !r.valueDeclarations.has(l)
  }
  class kn extends ce {
    __init() {
      this.hadExport = !1
    }
    __init2() {
      this.hadNamedExport = !1
    }
    __init3() {
      this.hadDefaultExport = !1
    }
    constructor(e, t, n, r, o, i, a, l, c, p, f, h) {
      ;(super(),
        (this.rootTransformer = e),
        (this.tokens = t),
        (this.importProcessor = n),
        (this.nameManager = r),
        (this.helperManager = o),
        (this.reactHotLoaderTransformer = i),
        (this.enableLegacyBabel5ModuleInterop = a),
        (this.enableLegacyTypeScriptModuleInterop = l),
        (this.isTypeScriptTransformEnabled = c),
        (this.isFlowTransformEnabled = p),
        (this.preserveDynamicImport = f),
        (this.keepUnusedImports = h),
        kn.prototype.__init.call(this),
        kn.prototype.__init2.call(this),
        kn.prototype.__init3.call(this),
        (this.declarationInfo = c ? Gr(t) : vo))
    }
    getPrefixCode() {
      let e = ""
      if (this.hadExport) e += 'Object.defineProperty(exports, "__esModule", {value: true});'
      return e
    }
    getSuffixCode() {
      if (this.enableLegacyBabel5ModuleInterop && this.hadDefaultExport && !this.hadNamedExport)
        return `
module.exports = exports.default;
`
      return ""
    }
    process() {
      if (this.tokens.matches3(s._import, s.name, s.eq)) return this.processImportEquals()
      if (this.tokens.matches1(s._import)) return (this.processImport(), !0)
      if (this.tokens.matches2(s._export, s.eq))
        return (this.tokens.replaceToken("module.exports"), !0)
      if (this.tokens.matches1(s._export) && !this.tokens.currentToken().isType)
        return ((this.hadExport = !0), this.processExport())
      if (this.tokens.matches2(s.name, s.postIncDec)) {
        if (this.processPostIncDec()) return !0
      }
      if (this.tokens.matches1(s.name) || this.tokens.matches1(s.jsxName))
        return this.processIdentifier()
      if (this.tokens.matches1(s.eq)) return this.processAssignment()
      if (this.tokens.matches1(s.assign)) return this.processComplexAssignment()
      if (this.tokens.matches1(s.preIncDec)) return this.processPreIncDec()
      return !1
    }
    processImportEquals() {
      let e = this.tokens.identifierNameAtIndex(this.tokens.currentIndex() + 1)
      if (this.importProcessor.shouldAutomaticallyElideImportedName(e)) Jr(this.tokens)
      else this.tokens.replaceToken("const")
      return !0
    }
    processImport() {
      if (this.tokens.matches2(s._import, s.parenL)) {
        if (this.preserveDynamicImport) {
          this.tokens.copyToken()
          return
        }
        let t = this.enableLegacyTypeScriptModuleInterop
          ? ""
          : `${this.helperManager.getHelperName("interopRequireWildcard")}(`
        this.tokens.replaceToken(`Promise.resolve().then(() => ${t}require`)
        let n = this.tokens.currentToken().contextId
        if (n == null) throw Error("Expected context ID on dynamic import invocation.")
        this.tokens.copyToken()
        while (!this.tokens.matchesContextIdAndLabel(s.parenR, n))
          this.rootTransformer.processToken()
        this.tokens.replaceToken(t ? ")))" : "))")
        return
      }
      if (this.removeImportAndDetectIfShouldElide()) this.tokens.removeToken()
      else {
        let t = this.tokens.stringValue()
        ;(this.tokens.replaceTokenTrimmingLeftWhitespace(this.importProcessor.claimImportCode(t)),
          this.tokens.appendCode(this.importProcessor.claimImportCode(t)))
      }
      if ((Tt(this.tokens), this.tokens.matches1(s.semi))) this.tokens.removeToken()
    }
    removeImportAndDetectIfShouldElide() {
      if (
        (this.tokens.removeInitialToken(),
        this.tokens.matchesContextual(m._type) &&
          !this.tokens.matches1AtIndex(this.tokens.currentIndex() + 1, s.comma) &&
          !this.tokens.matchesContextualAtIndex(this.tokens.currentIndex() + 1, m._from))
      )
        return (this.removeRemainingImport(), !0)
      if (this.tokens.matches1(s.name) || this.tokens.matches1(s.star))
        return (this.removeRemainingImport(), !1)
      if (this.tokens.matches1(s.string)) return !1
      let e = !1,
        t = !1
      while (!this.tokens.matches1(s.string)) {
        if ((!e && this.tokens.matches1(s.braceL)) || this.tokens.matches1(s.comma)) {
          if ((this.tokens.removeToken(), !this.tokens.matches1(s.braceR))) t = !0
          if (
            this.tokens.matches2(s.name, s.comma) ||
            this.tokens.matches2(s.name, s.braceR) ||
            this.tokens.matches4(s.name, s.name, s.name, s.comma) ||
            this.tokens.matches4(s.name, s.name, s.name, s.braceR)
          )
            e = !0
        }
        this.tokens.removeToken()
      }
      if (this.keepUnusedImports) return !1
      if (this.isTypeScriptTransformEnabled) return !e
      else if (this.isFlowTransformEnabled) return t && !e
      else return !1
    }
    removeRemainingImport() {
      while (!this.tokens.matches1(s.string)) this.tokens.removeToken()
    }
    processIdentifier() {
      let e = this.tokens.currentToken()
      if (e.shadowsGlobal) return !1
      if (e.identifierRole === O.ObjectShorthand) return this.processObjectShorthand()
      if (e.identifierRole !== O.Access) return !1
      let t = this.importProcessor.getIdentifierReplacement(this.tokens.identifierNameForToken(e))
      if (!t) return !1
      let n = this.tokens.currentIndex() + 1
      while (n < this.tokens.tokens.length && this.tokens.tokens[n].type === s.parenR) n++
      if (this.tokens.tokens[n].type === s.parenL)
        if (
          this.tokens.tokenAtRelativeIndex(1).type === s.parenL &&
          this.tokens.tokenAtRelativeIndex(-1).type !== s._new
        )
          (this.tokens.replaceToken(`${t}.call(void 0, `),
            this.tokens.removeToken(),
            this.rootTransformer.processBalancedCode(),
            this.tokens.copyExpectedToken(s.parenR))
        else this.tokens.replaceToken(`(0, ${t})`)
      else this.tokens.replaceToken(t)
      return !0
    }
    processObjectShorthand() {
      let e = this.tokens.identifierName(),
        t = this.importProcessor.getIdentifierReplacement(e)
      if (!t) return !1
      return (this.tokens.replaceToken(`${e}: ${t}`), !0)
    }
    processExport() {
      if (
        this.tokens.matches2(s._export, s._enum) ||
        this.tokens.matches3(s._export, s._const, s._enum)
      )
        return ((this.hadNamedExport = !0), !1)
      if (this.tokens.matches2(s._export, s._default)) {
        if (this.tokens.matches3(s._export, s._default, s._enum))
          return ((this.hadDefaultExport = !0), !1)
        return (this.processExportDefault(), !0)
      } else if (this.tokens.matches2(s._export, s.braceL))
        return (this.processExportBindings(), !0)
      else if (
        this.tokens.matches2(s._export, s.name) &&
        this.tokens.matchesContextualAtIndex(this.tokens.currentIndex() + 1, m._type)
      ) {
        if (
          (this.tokens.removeInitialToken(),
          this.tokens.removeToken(),
          this.tokens.matches1(s.braceL))
        ) {
          while (!this.tokens.matches1(s.braceR)) this.tokens.removeToken()
          this.tokens.removeToken()
        } else if ((this.tokens.removeToken(), this.tokens.matches1(s._as)))
          (this.tokens.removeToken(), this.tokens.removeToken())
        if (
          this.tokens.matchesContextual(m._from) &&
          this.tokens.matches1AtIndex(this.tokens.currentIndex() + 1, s.string)
        )
          (this.tokens.removeToken(), this.tokens.removeToken(), Tt(this.tokens))
        return !0
      }
      if (
        ((this.hadNamedExport = !0),
        this.tokens.matches2(s._export, s._var) ||
          this.tokens.matches2(s._export, s._let) ||
          this.tokens.matches2(s._export, s._const))
      )
        return (this.processExportVar(), !0)
      else if (
        this.tokens.matches2(s._export, s._function) ||
        this.tokens.matches3(s._export, s.name, s._function)
      )
        return (this.processExportFunction(), !0)
      else if (
        this.tokens.matches2(s._export, s._class) ||
        this.tokens.matches3(s._export, s._abstract, s._class) ||
        this.tokens.matches2(s._export, s.at)
      )
        return (this.processExportClass(), !0)
      else if (this.tokens.matches2(s._export, s.star)) return (this.processExportStar(), !0)
      else throw Error("Unrecognized export syntax.")
    }
    processAssignment() {
      let e = this.tokens.currentIndex(),
        t = this.tokens.tokens[e - 1]
      if (t.isType || t.type !== s.name) return !1
      if (t.shadowsGlobal) return !1
      if (e >= 2 && this.tokens.matches1AtIndex(e - 2, s.dot)) return !1
      if (e >= 2 && [s._var, s._let, s._const].includes(this.tokens.tokens[e - 2].type)) return !1
      let n = this.importProcessor.resolveExportBinding(this.tokens.identifierNameForToken(t))
      if (!n) return !1
      return (this.tokens.copyToken(), this.tokens.appendCode(` ${n} =`), !0)
    }
    processComplexAssignment() {
      let e = this.tokens.currentIndex(),
        t = this.tokens.tokens[e - 1]
      if (t.type !== s.name) return !1
      if (t.shadowsGlobal) return !1
      if (e >= 2 && this.tokens.matches1AtIndex(e - 2, s.dot)) return !1
      let n = this.importProcessor.resolveExportBinding(this.tokens.identifierNameForToken(t))
      if (!n) return !1
      return (this.tokens.appendCode(` = ${n}`), this.tokens.copyToken(), !0)
    }
    processPreIncDec() {
      let e = this.tokens.currentIndex(),
        t = this.tokens.tokens[e + 1]
      if (t.type !== s.name) return !1
      if (t.shadowsGlobal) return !1
      if (
        e + 2 < this.tokens.tokens.length &&
        (this.tokens.matches1AtIndex(e + 2, s.dot) ||
          this.tokens.matches1AtIndex(e + 2, s.bracketL) ||
          this.tokens.matches1AtIndex(e + 2, s.parenL))
      )
        return !1
      let n = this.tokens.identifierNameForToken(t),
        r = this.importProcessor.resolveExportBinding(n)
      if (!r) return !1
      return (this.tokens.appendCode(`${r} = `), this.tokens.copyToken(), !0)
    }
    processPostIncDec() {
      let e = this.tokens.currentIndex(),
        t = this.tokens.tokens[e],
        n = this.tokens.tokens[e + 1]
      if (t.type !== s.name) return !1
      if (t.shadowsGlobal) return !1
      if (e >= 1 && this.tokens.matches1AtIndex(e - 1, s.dot)) return !1
      let r = this.tokens.identifierNameForToken(t),
        o = this.importProcessor.resolveExportBinding(r)
      if (!o) return !1
      let i = this.tokens.rawCodeForToken(n),
        a = this.importProcessor.getIdentifierReplacement(r) || r
      if (i === "++") this.tokens.replaceToken(`(${a} = ${o} = ${a} + 1, ${a} - 1)`)
      else if (i === "--") this.tokens.replaceToken(`(${a} = ${o} = ${a} - 1, ${a} + 1)`)
      else throw Error(`Unexpected operator: ${i}`)
      return (this.tokens.removeToken(), !0)
    }
    processExportDefault() {
      let e = !0
      if (
        this.tokens.matches4(s._export, s._default, s._function, s.name) ||
        (this.tokens.matches5(s._export, s._default, s.name, s._function, s.name) &&
          this.tokens.matchesContextualAtIndex(this.tokens.currentIndex() + 2, m._async))
      ) {
        ;(this.tokens.removeInitialToken(), this.tokens.removeToken())
        let t = this.processNamedFunction()
        this.tokens.appendCode(` exports.default = ${t};`)
      } else if (
        this.tokens.matches4(s._export, s._default, s._class, s.name) ||
        this.tokens.matches5(s._export, s._default, s._abstract, s._class, s.name) ||
        this.tokens.matches3(s._export, s._default, s.at)
      ) {
        if (
          (this.tokens.removeInitialToken(),
          this.tokens.removeToken(),
          this.copyDecorators(),
          this.tokens.matches1(s._abstract))
        )
          this.tokens.removeToken()
        let t = this.rootTransformer.processNamedClass()
        this.tokens.appendCode(` exports.default = ${t};`)
      } else if (
        Xr(
          this.isTypeScriptTransformEnabled,
          this.keepUnusedImports,
          this.tokens,
          this.declarationInfo,
        )
      )
        ((e = !1),
          this.tokens.removeInitialToken(),
          this.tokens.removeToken(),
          this.tokens.removeToken())
      else if (this.reactHotLoaderTransformer) {
        let t = this.nameManager.claimFreeName("_default")
        ;(this.tokens.replaceToken(`let ${t}; exports.`),
          this.tokens.copyToken(),
          this.tokens.appendCode(` = ${t} =`),
          this.reactHotLoaderTransformer.setExtractedDefaultExportName(t))
      } else
        (this.tokens.replaceToken("exports."),
          this.tokens.copyToken(),
          this.tokens.appendCode(" ="))
      if (e) this.hadDefaultExport = !0
    }
    copyDecorators() {
      while (this.tokens.matches1(s.at))
        if ((this.tokens.copyToken(), this.tokens.matches1(s.parenL)))
          (this.tokens.copyExpectedToken(s.parenL),
            this.rootTransformer.processBalancedCode(),
            this.tokens.copyExpectedToken(s.parenR))
        else {
          this.tokens.copyExpectedToken(s.name)
          while (this.tokens.matches1(s.dot))
            (this.tokens.copyExpectedToken(s.dot), this.tokens.copyExpectedToken(s.name))
          if (this.tokens.matches1(s.parenL))
            (this.tokens.copyExpectedToken(s.parenL),
              this.rootTransformer.processBalancedCode(),
              this.tokens.copyExpectedToken(s.parenR))
        }
    }
    processExportVar() {
      if (this.isSimpleExportVar()) this.processSimpleExportVar()
      else this.processComplexExportVar()
    }
    isSimpleExportVar() {
      let e = this.tokens.currentIndex()
      if ((e++, e++, !this.tokens.matches1AtIndex(e, s.name))) return !1
      e++
      while (e < this.tokens.tokens.length && this.tokens.tokens[e].isType) e++
      if (!this.tokens.matches1AtIndex(e, s.eq)) return !1
      return !0
    }
    processSimpleExportVar() {
      ;(this.tokens.removeInitialToken(), this.tokens.copyToken())
      let e = this.tokens.identifierName()
      while (!this.tokens.matches1(s.eq)) this.rootTransformer.processToken()
      let t = this.tokens.currentToken().rhsEndIndex
      if (t == null) throw Error("Expected = token with an end index.")
      while (this.tokens.currentIndex() < t) this.rootTransformer.processToken()
      this.tokens.appendCode(`; exports.${e} = ${e}`)
    }
    processComplexExportVar() {
      ;(this.tokens.removeInitialToken(), this.tokens.removeToken())
      let e = this.tokens.matches1(s.braceL)
      if (e) this.tokens.appendCode("(")
      let t = 0
      while (!0)
        if (
          this.tokens.matches1(s.braceL) ||
          this.tokens.matches1(s.dollarBraceL) ||
          this.tokens.matches1(s.bracketL)
        )
          (t++, this.tokens.copyToken())
        else if (this.tokens.matches1(s.braceR) || this.tokens.matches1(s.bracketR))
          (t--, this.tokens.copyToken())
        else if (t === 0 && !this.tokens.matches1(s.name) && !this.tokens.currentToken().isType)
          break
        else if (this.tokens.matches1(s.eq)) {
          let n = this.tokens.currentToken().rhsEndIndex
          if (n == null) throw Error("Expected = token with an end index.")
          while (this.tokens.currentIndex() < n) this.rootTransformer.processToken()
        } else {
          let n = this.tokens.currentToken()
          if (Ws(n)) {
            let r = this.tokens.identifierName(),
              o = this.importProcessor.getIdentifierReplacement(r)
            if (o === null) throw Error(`Expected a replacement for ${r} in \`export var\` syntax.`)
            if (zm(n)) o = `${r}: ${o}`
            this.tokens.replaceToken(o)
          } else this.rootTransformer.processToken()
        }
      if (e) {
        let n = this.tokens.currentToken().rhsEndIndex
        if (n == null) throw Error("Expected = token with an end index.")
        while (this.tokens.currentIndex() < n) this.rootTransformer.processToken()
        this.tokens.appendCode(")")
      }
    }
    processExportFunction() {
      this.tokens.replaceToken("")
      let e = this.processNamedFunction()
      this.tokens.appendCode(` exports.${e} = ${e};`)
    }
    processNamedFunction() {
      if (this.tokens.matches1(s._function)) this.tokens.copyToken()
      else if (this.tokens.matches2(s.name, s._function)) {
        if (!this.tokens.matchesContextual(m._async))
          throw Error("Expected async keyword in function export.")
        ;(this.tokens.copyToken(), this.tokens.copyToken())
      }
      if (this.tokens.matches1(s.star)) this.tokens.copyToken()
      if (!this.tokens.matches1(s.name))
        throw Error("Expected identifier for exported function name.")
      let e = this.tokens.identifierName()
      if ((this.tokens.copyToken(), this.tokens.currentToken().isType)) {
        this.tokens.removeInitialToken()
        while (this.tokens.currentToken().isType) this.tokens.removeToken()
      }
      return (
        this.tokens.copyExpectedToken(s.parenL),
        this.rootTransformer.processBalancedCode(),
        this.tokens.copyExpectedToken(s.parenR),
        this.rootTransformer.processPossibleTypeRange(),
        this.tokens.copyExpectedToken(s.braceL),
        this.rootTransformer.processBalancedCode(),
        this.tokens.copyExpectedToken(s.braceR),
        e
      )
    }
    processExportClass() {
      if (
        (this.tokens.removeInitialToken(), this.copyDecorators(), this.tokens.matches1(s._abstract))
      )
        this.tokens.removeToken()
      let e = this.rootTransformer.processNamedClass()
      this.tokens.appendCode(` exports.${e} = ${e};`)
    }
    processExportBindings() {
      ;(this.tokens.removeInitialToken(), this.tokens.removeToken())
      let e = zr(this.tokens),
        t = []
      while (!0) {
        if (this.tokens.matches1(s.braceR)) {
          this.tokens.removeToken()
          break
        }
        let n = nt(this.tokens)
        while (this.tokens.currentIndex() < n.endIndex) this.tokens.removeToken()
        if (!(n.isType || (!e && this.shouldElideExportedIdentifier(n.leftName)))) {
          let o = n.rightName
          if (o === "default") this.hadDefaultExport = !0
          else this.hadNamedExport = !0
          let i = n.leftName,
            a = this.importProcessor.getIdentifierReplacement(i)
          t.push(`exports.${o} = ${a || i};`)
        }
        if (this.tokens.matches1(s.braceR)) {
          this.tokens.removeToken()
          break
        }
        if (this.tokens.matches2(s.comma, s.braceR)) {
          ;(this.tokens.removeToken(), this.tokens.removeToken())
          break
        } else if (this.tokens.matches1(s.comma)) this.tokens.removeToken()
        else throw Error(`Unexpected token: ${JSON.stringify(this.tokens.currentToken())}`)
      }
      if (this.tokens.matchesContextual(m._from)) {
        this.tokens.removeToken()
        let n = this.tokens.stringValue()
        ;(this.tokens.replaceTokenTrimmingLeftWhitespace(this.importProcessor.claimImportCode(n)),
          Tt(this.tokens))
      } else this.tokens.appendCode(t.join(" "))
      if (this.tokens.matches1(s.semi)) this.tokens.removeToken()
    }
    processExportStar() {
      this.tokens.removeInitialToken()
      while (!this.tokens.matches1(s.string)) this.tokens.removeToken()
      let e = this.tokens.stringValue()
      if (
        (this.tokens.replaceTokenTrimmingLeftWhitespace(this.importProcessor.claimImportCode(e)),
        Tt(this.tokens),
        this.tokens.matches1(s.semi))
      )
        this.tokens.removeToken()
    }
    shouldElideExportedIdentifier(e) {
      return (
        this.isTypeScriptTransformEnabled &&
        !this.keepUnusedImports &&
        !this.declarationInfo.valueDeclarations.has(e)
      )
    }
  }
  class Ro extends ce {
    constructor(e, t, n, r, o, i, a, l) {
      ;(super(),
        (this.tokens = e),
        (this.nameManager = t),
        (this.helperManager = n),
        (this.reactHotLoaderTransformer = r),
        (this.isTypeScriptTransformEnabled = o),
        (this.isFlowTransformEnabled = i),
        (this.keepUnusedImports = a),
        (this.nonTypeIdentifiers = o && !a ? Ks(e, l) : new Set()),
        (this.declarationInfo = o && !a ? Gr(e) : vo),
        (this.injectCreateRequireForImportRequire = Boolean(l.injectCreateRequireForImportRequire)))
    }
    process() {
      if (this.tokens.matches3(s._import, s.name, s.eq)) return this.processImportEquals()
      if (
        this.tokens.matches4(s._import, s.name, s.name, s.eq) &&
        this.tokens.matchesContextualAtIndex(this.tokens.currentIndex() + 1, m._type)
      ) {
        this.tokens.removeInitialToken()
        for (let e = 0; e < 7; e++) this.tokens.removeToken()
        return !0
      }
      if (this.tokens.matches2(s._export, s.eq))
        return (this.tokens.replaceToken("module.exports"), !0)
      if (
        this.tokens.matches5(s._export, s._import, s.name, s.name, s.eq) &&
        this.tokens.matchesContextualAtIndex(this.tokens.currentIndex() + 2, m._type)
      ) {
        this.tokens.removeInitialToken()
        for (let e = 0; e < 8; e++) this.tokens.removeToken()
        return !0
      }
      if (this.tokens.matches1(s._import)) return this.processImport()
      if (this.tokens.matches2(s._export, s._default)) return this.processExportDefault()
      if (this.tokens.matches2(s._export, s.braceL)) return this.processNamedExports()
      if (
        this.tokens.matches2(s._export, s.name) &&
        this.tokens.matchesContextualAtIndex(this.tokens.currentIndex() + 1, m._type)
      ) {
        if (
          (this.tokens.removeInitialToken(),
          this.tokens.removeToken(),
          this.tokens.matches1(s.braceL))
        ) {
          while (!this.tokens.matches1(s.braceR)) this.tokens.removeToken()
          this.tokens.removeToken()
        } else if ((this.tokens.removeToken(), this.tokens.matches1(s._as)))
          (this.tokens.removeToken(), this.tokens.removeToken())
        if (
          this.tokens.matchesContextual(m._from) &&
          this.tokens.matches1AtIndex(this.tokens.currentIndex() + 1, s.string)
        )
          (this.tokens.removeToken(), this.tokens.removeToken(), Tt(this.tokens))
        return !0
      }
      return !1
    }
    processImportEquals() {
      let e = this.tokens.identifierNameAtIndex(this.tokens.currentIndex() + 1)
      if (this.shouldAutomaticallyElideImportedName(e)) Jr(this.tokens)
      else if (this.injectCreateRequireForImportRequire)
        (this.tokens.replaceToken("const"),
          this.tokens.copyToken(),
          this.tokens.copyToken(),
          this.tokens.replaceToken(this.helperManager.getHelperName("require")))
      else this.tokens.replaceToken("const")
      return !0
    }
    processImport() {
      if (this.tokens.matches2(s._import, s.parenL)) return !1
      let e = this.tokens.snapshot()
      if (this.removeImportTypeBindings()) {
        this.tokens.restoreToSnapshot(e)
        while (!this.tokens.matches1(s.string)) this.tokens.removeToken()
        if ((this.tokens.removeToken(), Tt(this.tokens), this.tokens.matches1(s.semi)))
          this.tokens.removeToken()
      }
      return !0
    }
    removeImportTypeBindings() {
      if (
        (this.tokens.copyExpectedToken(s._import),
        this.tokens.matchesContextual(m._type) &&
          !this.tokens.matches1AtIndex(this.tokens.currentIndex() + 1, s.comma) &&
          !this.tokens.matchesContextualAtIndex(this.tokens.currentIndex() + 1, m._from))
      )
        return !0
      if (this.tokens.matches1(s.string)) return (this.tokens.copyToken(), !1)
      if (
        this.tokens.matchesContextual(m._module) &&
        this.tokens.matchesContextualAtIndex(this.tokens.currentIndex() + 2, m._from)
      )
        this.tokens.copyToken()
      let e = !1,
        t = !1,
        n = !1
      if (this.tokens.matches1(s.name)) {
        if (this.shouldAutomaticallyElideImportedName(this.tokens.identifierName())) {
          if ((this.tokens.removeToken(), this.tokens.matches1(s.comma))) this.tokens.removeToken()
        } else if (((e = !0), this.tokens.copyToken(), this.tokens.matches1(s.comma)))
          ((n = !0), this.tokens.removeToken())
      }
      if (this.tokens.matches1(s.star))
        if (this.shouldAutomaticallyElideImportedName(this.tokens.identifierNameAtRelativeIndex(2)))
          (this.tokens.removeToken(), this.tokens.removeToken(), this.tokens.removeToken())
        else {
          if (n) this.tokens.appendCode(",")
          ;((e = !0),
            this.tokens.copyExpectedToken(s.star),
            this.tokens.copyExpectedToken(s.name),
            this.tokens.copyExpectedToken(s.name))
        }
      else if (this.tokens.matches1(s.braceL)) {
        if (n) this.tokens.appendCode(",")
        this.tokens.copyToken()
        while (!this.tokens.matches1(s.braceR)) {
          t = !0
          let r = nt(this.tokens)
          if (r.isType || this.shouldAutomaticallyElideImportedName(r.rightName)) {
            while (this.tokens.currentIndex() < r.endIndex) this.tokens.removeToken()
            if (this.tokens.matches1(s.comma)) this.tokens.removeToken()
          } else {
            e = !0
            while (this.tokens.currentIndex() < r.endIndex) this.tokens.copyToken()
            if (this.tokens.matches1(s.comma)) this.tokens.copyToken()
          }
        }
        this.tokens.copyExpectedToken(s.braceR)
      }
      if (this.keepUnusedImports) return !1
      if (this.isTypeScriptTransformEnabled) return !e
      else if (this.isFlowTransformEnabled) return t && !e
      else return !1
    }
    shouldAutomaticallyElideImportedName(e) {
      return (
        this.isTypeScriptTransformEnabled &&
        !this.keepUnusedImports &&
        !this.nonTypeIdentifiers.has(e)
      )
    }
    processExportDefault() {
      if (
        Xr(
          this.isTypeScriptTransformEnabled,
          this.keepUnusedImports,
          this.tokens,
          this.declarationInfo,
        )
      )
        return (
          this.tokens.removeInitialToken(),
          this.tokens.removeToken(),
          this.tokens.removeToken(),
          !0
        )
      if (
        !(
          this.tokens.matches4(s._export, s._default, s._function, s.name) ||
          (this.tokens.matches5(s._export, s._default, s.name, s._function, s.name) &&
            this.tokens.matchesContextualAtIndex(this.tokens.currentIndex() + 2, m._async)) ||
          this.tokens.matches4(s._export, s._default, s._class, s.name) ||
          this.tokens.matches5(s._export, s._default, s._abstract, s._class, s.name)
        ) &&
        this.reactHotLoaderTransformer
      ) {
        let t = this.nameManager.claimFreeName("_default")
        return (
          this.tokens.replaceToken(`let ${t}; export`),
          this.tokens.copyToken(),
          this.tokens.appendCode(` ${t} =`),
          this.reactHotLoaderTransformer.setExtractedDefaultExportName(t),
          !0
        )
      }
      return !1
    }
    processNamedExports() {
      if (!this.isTypeScriptTransformEnabled) return !1
      ;(this.tokens.copyExpectedToken(s._export), this.tokens.copyExpectedToken(s.braceL))
      let e = zr(this.tokens),
        t = !1
      while (!this.tokens.matches1(s.braceR)) {
        let n = nt(this.tokens)
        if (n.isType || (!e && this.shouldElideExportedName(n.leftName))) {
          while (this.tokens.currentIndex() < n.endIndex) this.tokens.removeToken()
          if (this.tokens.matches1(s.comma)) this.tokens.removeToken()
        } else {
          t = !0
          while (this.tokens.currentIndex() < n.endIndex) this.tokens.copyToken()
          if (this.tokens.matches1(s.comma)) this.tokens.copyToken()
        }
      }
      if ((this.tokens.copyExpectedToken(s.braceR), !this.keepUnusedImports && e && !t))
        (this.tokens.removeToken(), this.tokens.removeToken(), Tt(this.tokens))
      return !0
    }
    shouldElideExportedName(e) {
      return (
        this.isTypeScriptTransformEnabled &&
        !this.keepUnusedImports &&
        this.declarationInfo.typeDeclarations.has(e) &&
        !this.declarationInfo.valueDeclarations.has(e)
      )
    }
  }
  class So extends ce {
    constructor(e, t, n) {
      ;(super(),
        (this.rootTransformer = e),
        (this.tokens = t),
        (this.isImportsTransformEnabled = n))
    }
    process() {
      if (
        this.rootTransformer.processPossibleArrowParamEnd() ||
        this.rootTransformer.processPossibleAsyncArrowWithTypeParams() ||
        this.rootTransformer.processPossibleTypeRange()
      )
        return !0
      if (this.tokens.matches1(s._enum)) return (this.processEnum(), !0)
      if (this.tokens.matches2(s._export, s._enum)) return (this.processNamedExportEnum(), !0)
      if (this.tokens.matches3(s._export, s._default, s._enum))
        return (this.processDefaultExportEnum(), !0)
      return !1
    }
    processNamedExportEnum() {
      if (this.isImportsTransformEnabled) {
        this.tokens.removeInitialToken()
        let e = this.tokens.identifierNameAtRelativeIndex(1)
        ;(this.processEnum(), this.tokens.appendCode(` exports.${e} = ${e};`))
      } else (this.tokens.copyToken(), this.processEnum())
    }
    processDefaultExportEnum() {
      ;(this.tokens.removeInitialToken(), this.tokens.removeToken())
      let e = this.tokens.identifierNameAtRelativeIndex(1)
      if ((this.processEnum(), this.isImportsTransformEnabled))
        this.tokens.appendCode(` exports.default = ${e};`)
      else this.tokens.appendCode(` export default ${e};`)
    }
    processEnum() {
      ;(this.tokens.replaceToken("const"), this.tokens.copyExpectedToken(s.name))
      let e = !1
      if (this.tokens.matchesContextual(m._of))
        (this.tokens.removeToken(),
          (e = this.tokens.matchesContextual(m._symbol)),
          this.tokens.removeToken())
      let t = this.tokens.matches3(s.braceL, s.name, s.eq)
      this.tokens.appendCode(' = require("flow-enums-runtime")')
      let n = !e && !t
      this.tokens.replaceTokenTrimmingLeftWhitespace(n ? ".Mirrored([" : "({")
      while (!this.tokens.matches1(s.braceR)) {
        if (this.tokens.matches1(s.ellipsis)) {
          this.tokens.removeToken()
          break
        }
        if ((this.processEnumElement(e, t), this.tokens.matches1(s.comma))) this.tokens.copyToken()
      }
      this.tokens.replaceToken(n ? "]);" : "});")
    }
    processEnumElement(e, t) {
      if (e) {
        let n = this.tokens.identifierName()
        ;(this.tokens.copyToken(), this.tokens.appendCode(`: Symbol("${n}")`))
      } else if (t)
        (this.tokens.copyToken(),
          this.tokens.replaceTokenTrimmingLeftWhitespace(":"),
          this.tokens.copyToken())
      else this.tokens.replaceToken(`"${this.tokens.identifierName()}"`)
    }
  }
  function b_(e) {
    let t = void 0,
      n = e[0],
      r = 1
    while (r < e.length) {
      let o = e[r],
        i = e[r + 1]
      if (((r += 2), (o === "optionalAccess" || o === "optionalCall") && n == null)) return
      if (o === "access" || o === "optionalAccess") ((t = n), (n = i(n)))
      else if (o === "call" || o === "optionalCall")
        ((n = i((...a) => n.call(t, ...a))), (t = void 0))
    }
    return n
  }
  var _o = "jest",
    w_ = ["mock", "unmock", "enableAutomock", "disableAutomock"]
  class Kr extends ce {
    __init() {
      this.hoistedFunctionNames = []
    }
    constructor(e, t, n, r) {
      ;(super(),
        (this.rootTransformer = e),
        (this.tokens = t),
        (this.nameManager = n),
        (this.importProcessor = r),
        Kr.prototype.__init.call(this))
    }
    process() {
      if (
        this.tokens.currentToken().scopeDepth === 0 &&
        this.tokens.matches4(s.name, s.dot, s.name, s.parenL) &&
        this.tokens.identifierName() === _o
      ) {
        if (
          b_([
            this,
            "access",
            (e) => e.importProcessor,
            "optionalAccess",
            (e) => e.getGlobalNames,
            "call",
            (e) => e(),
            "optionalAccess",
            (e) => e.has,
            "call",
            (e) => e(_o),
          ])
        )
          return !1
        return this.extractHoistedCalls()
      }
      return !1
    }
    getHoistedCode() {
      if (this.hoistedFunctionNames.length > 0)
        return this.hoistedFunctionNames.map((e) => `${e}();`).join("")
      return ""
    }
    extractHoistedCalls() {
      this.tokens.removeToken()
      let e = !1
      while (this.tokens.matches3(s.dot, s.name, s.parenL)) {
        let t = this.tokens.identifierNameAtIndex(this.tokens.currentIndex() + 1)
        if (w_.includes(t)) {
          let r = this.nameManager.claimFreeName("__jestHoist")
          ;(this.hoistedFunctionNames.push(r),
            this.tokens.replaceToken(`function ${r}(){${_o}.`),
            this.tokens.copyToken(),
            this.tokens.copyToken(),
            this.rootTransformer.processBalancedCode(),
            this.tokens.copyExpectedToken(s.parenR),
            this.tokens.appendCode(";}"),
            (e = !1))
        } else {
          if (e) this.tokens.copyToken()
          else this.tokens.replaceToken(`${_o}.`)
          ;(this.tokens.copyToken(),
            this.tokens.copyToken(),
            this.rootTransformer.processBalancedCode(),
            this.tokens.copyExpectedToken(s.parenR),
            (e = !0))
        }
      }
      return !0
    }
  }
  class To extends ce {
    constructor(e) {
      ;(super(), (this.tokens = e))
    }
    process() {
      if (this.tokens.matches1(s.num)) {
        let e = this.tokens.currentTokenCode()
        if (e.includes("_")) return (this.tokens.replaceToken(e.replace(/_/g, "")), !0)
      }
      return !1
    }
  }
  class Eo extends ce {
    constructor(e, t) {
      ;(super(), (this.tokens = e), (this.nameManager = t))
    }
    process() {
      if (this.tokens.matches2(s._catch, s.braceL))
        return (
          this.tokens.copyToken(),
          this.tokens.appendCode(` (${this.nameManager.claimFreeName("e")})`),
          !0
        )
      return !1
    }
  }
  class Io extends ce {
    constructor(e, t) {
      ;(super(), (this.tokens = e), (this.nameManager = t))
    }
    process() {
      if (this.tokens.matches1(s.nullishCoalescing)) {
        let n = this.tokens.currentToken()
        if (this.tokens.tokens[n.nullishStartIndex].isAsyncOperation)
          this.tokens.replaceTokenTrimmingLeftWhitespace(", async () => (")
        else this.tokens.replaceTokenTrimmingLeftWhitespace(", () => (")
        return !0
      }
      if (this.tokens.matches1(s._delete)) {
        if (this.tokens.tokenAtRelativeIndex(1).isOptionalChainStart)
          return (this.tokens.removeInitialToken(), !0)
      }
      let t = this.tokens.currentToken().subscriptStartIndex
      if (
        t != null &&
        this.tokens.tokens[t].isOptionalChainStart &&
        this.tokens.tokenAtRelativeIndex(-1).type !== s._super
      ) {
        let n = this.nameManager.claimFreeName("_"),
          r
        if (t > 0 && this.tokens.matches1AtIndex(t - 1, s._delete) && this.isLastSubscriptInChain())
          r = `${n} => delete ${n}`
        else r = `${n} => ${n}`
        if (this.tokens.tokens[t].isAsyncOperation) r = `async ${r}`
        if (
          this.tokens.matches2(s.questionDot, s.parenL) ||
          this.tokens.matches2(s.questionDot, s.lessThan)
        ) {
          if (this.justSkippedSuper()) this.tokens.appendCode(".bind(this)")
          this.tokens.replaceTokenTrimmingLeftWhitespace(`, 'optionalCall', ${r}`)
        } else if (this.tokens.matches2(s.questionDot, s.bracketL))
          this.tokens.replaceTokenTrimmingLeftWhitespace(`, 'optionalAccess', ${r}`)
        else if (this.tokens.matches1(s.questionDot))
          this.tokens.replaceTokenTrimmingLeftWhitespace(`, 'optionalAccess', ${r}.`)
        else if (this.tokens.matches1(s.dot))
          this.tokens.replaceTokenTrimmingLeftWhitespace(`, 'access', ${r}.`)
        else if (this.tokens.matches1(s.bracketL))
          this.tokens.replaceTokenTrimmingLeftWhitespace(`, 'access', ${r}[`)
        else if (this.tokens.matches1(s.parenL)) {
          if (this.justSkippedSuper()) this.tokens.appendCode(".bind(this)")
          this.tokens.replaceTokenTrimmingLeftWhitespace(`, 'call', ${r}(`)
        } else throw Error("Unexpected subscript operator in optional chain.")
        return !0
      }
      return !1
    }
    isLastSubscriptInChain() {
      let e = 0
      for (let t = this.tokens.currentIndex() + 1; ; t++) {
        if (t >= this.tokens.tokens.length)
          throw Error("Reached the end of the code while finding the end of the access chain.")
        if (this.tokens.tokens[t].isOptionalChainStart) e++
        else if (this.tokens.tokens[t].isOptionalChainEnd) e--
        if (e < 0) return !0
        if (e === 0 && this.tokens.tokens[t].subscriptStartIndex != null) return !1
      }
    }
    justSkippedSuper() {
      let e = 0,
        t = this.tokens.currentIndex() - 1
      while (!0) {
        if (t < 0)
          throw Error("Reached the start of the code while finding the start of the access chain.")
        if (this.tokens.tokens[t].isOptionalChainStart) e--
        else if (this.tokens.tokens[t].isOptionalChainEnd) e++
        if (e < 0) return !1
        if (e === 0 && this.tokens.tokens[t].subscriptStartIndex != null)
          return this.tokens.tokens[t - 1].type === s._super
        t--
      }
    }
  }
  class Ao extends ce {
    constructor(e, t, n, r) {
      ;(super(),
        (this.rootTransformer = e),
        (this.tokens = t),
        (this.importProcessor = n),
        (this.options = r))
    }
    process() {
      let e = this.tokens.currentIndex()
      if (this.tokens.identifierName() === "createReactClass") {
        let t =
          this.importProcessor && this.importProcessor.getIdentifierReplacement("createReactClass")
        if (t) this.tokens.replaceToken(`(0, ${t})`)
        else this.tokens.copyToken()
        return (this.tryProcessCreateClassCall(e), !0)
      }
      if (
        this.tokens.matches3(s.name, s.dot, s.name) &&
        this.tokens.identifierName() === "React" &&
        this.tokens.identifierNameAtIndex(this.tokens.currentIndex() + 2) === "createClass"
      ) {
        let t = this.importProcessor
          ? this.importProcessor.getIdentifierReplacement("React") || "React"
          : "React"
        if (t) (this.tokens.replaceToken(t), this.tokens.copyToken(), this.tokens.copyToken())
        else (this.tokens.copyToken(), this.tokens.copyToken(), this.tokens.copyToken())
        return (this.tryProcessCreateClassCall(e), !0)
      }
      return !1
    }
    tryProcessCreateClassCall(e) {
      let t = this.findDisplayName(e)
      if (!t) return
      if (this.classNeedsDisplayName())
        (this.tokens.copyExpectedToken(s.parenL),
          this.tokens.copyExpectedToken(s.braceL),
          this.tokens.appendCode(`displayName: '${t}',`),
          this.rootTransformer.processBalancedCode(),
          this.tokens.copyExpectedToken(s.braceR),
          this.tokens.copyExpectedToken(s.parenR))
    }
    findDisplayName(e) {
      if (e < 2) return null
      if (this.tokens.matches2AtIndex(e - 2, s.name, s.eq))
        return this.tokens.identifierNameAtIndex(e - 2)
      if (e >= 2 && this.tokens.tokens[e - 2].identifierRole === O.ObjectKey)
        return this.tokens.identifierNameAtIndex(e - 2)
      if (this.tokens.matches2AtIndex(e - 2, s._export, s._default))
        return this.getDisplayNameFromFilename()
      return null
    }
    getDisplayNameFromFilename() {
      let t = (this.options.filePath || "unknown").split("/"),
        n = t[t.length - 1],
        r = n.lastIndexOf("."),
        o = r === -1 ? n : n.slice(0, r)
      if (o === "index" && t[t.length - 2]) return t[t.length - 2]
      else return o
    }
    classNeedsDisplayName() {
      let e = this.tokens.currentIndex()
      if (!this.tokens.matches2(s.parenL, s.braceL)) return !1
      let t = e + 1,
        n = this.tokens.tokens[t].contextId
      if (n == null) throw Error("Expected non-null context ID on object open-brace.")
      for (; e < this.tokens.tokens.length; e++) {
        let r = this.tokens.tokens[e]
        if (r.type === s.braceR && r.contextId === n) {
          e++
          break
        }
        if (
          this.tokens.identifierNameAtIndex(e) === "displayName" &&
          this.tokens.tokens[e].identifierRole === O.ObjectKey &&
          r.contextId === n
        )
          return !1
      }
      if (e === this.tokens.tokens.length)
        throw Error("Unexpected end of input when processing React class.")
      return (
        this.tokens.matches1AtIndex(e, s.parenR) ||
        this.tokens.matches2AtIndex(e, s.comma, s.parenR)
      )
    }
  }
  class Qr extends ce {
    __init() {
      this.extractedDefaultExportName = null
    }
    constructor(e, t) {
      ;(super(), (this.tokens = e), (this.filePath = t), Qr.prototype.__init.call(this))
    }
    setExtractedDefaultExportName(e) {
      this.extractedDefaultExportName = e
    }
    getPrefixCode() {
      return `
      (function () {
        var enterModule = require('react-hot-loader').enterModule;
        enterModule && enterModule(module);
      })();`
        .replace(/\s+/g, " ")
        .trim()
    }
    getSuffixCode() {
      let e = new Set()
      for (let n of this.tokens.tokens)
        if (!n.isType && Js(n) && n.identifierRole !== O.ImportDeclaration)
          e.add(this.tokens.identifierNameForToken(n))
      let t = Array.from(e).map((n) => ({ variableName: n, uniqueLocalName: n }))
      if (this.extractedDefaultExportName)
        t.push({ variableName: this.extractedDefaultExportName, uniqueLocalName: "default" })
      return `
;(function () {
  var reactHotLoader = require('react-hot-loader').default;
  var leaveModule = require('react-hot-loader').leaveModule;
  if (!reactHotLoader) {
    return;
  }
${t.map(
  ({ variableName: n, uniqueLocalName: r }) =>
    `  reactHotLoader.register(${n}, "${r}", ${JSON.stringify(this.filePath || "")});`,
).join(`
`)}
  leaveModule(module);
})();`
    }
    process() {
      return !1
    }
  }
  var v_ = new Set([
    "break",
    "case",
    "catch",
    "class",
    "const",
    "continue",
    "debugger",
    "default",
    "delete",
    "do",
    "else",
    "export",
    "extends",
    "finally",
    "for",
    "function",
    "if",
    "import",
    "in",
    "instanceof",
    "new",
    "return",
    "super",
    "switch",
    "this",
    "throw",
    "try",
    "typeof",
    "var",
    "void",
    "while",
    "with",
    "yield",
    "enum",
    "implements",
    "interface",
    "let",
    "package",
    "private",
    "protected",
    "public",
    "static",
    "await",
    "false",
    "null",
    "true",
  ])
  function Po(e) {
    if (e.length === 0) return !1
    if (!kt[e.charCodeAt(0)]) return !1
    for (let t = 1; t < e.length; t++) if (!Re[e.charCodeAt(t)]) return !1
    return !v_.has(e)
  }
  class Co extends ce {
    constructor(e, t, n) {
      ;(super(),
        (this.rootTransformer = e),
        (this.tokens = t),
        (this.isImportsTransformEnabled = n))
    }
    process() {
      if (
        this.rootTransformer.processPossibleArrowParamEnd() ||
        this.rootTransformer.processPossibleAsyncArrowWithTypeParams() ||
        this.rootTransformer.processPossibleTypeRange()
      )
        return !0
      if (
        this.tokens.matches1(s._public) ||
        this.tokens.matches1(s._protected) ||
        this.tokens.matches1(s._private) ||
        this.tokens.matches1(s._abstract) ||
        this.tokens.matches1(s._readonly) ||
        this.tokens.matches1(s._override) ||
        this.tokens.matches1(s.nonNullAssertion)
      )
        return (this.tokens.removeInitialToken(), !0)
      if (this.tokens.matches1(s._enum) || this.tokens.matches2(s._const, s._enum))
        return (this.processEnum(), !0)
      if (
        this.tokens.matches2(s._export, s._enum) ||
        this.tokens.matches3(s._export, s._const, s._enum)
      )
        return (this.processEnum(!0), !0)
      return !1
    }
    processEnum(e = !1) {
      this.tokens.removeInitialToken()
      while (this.tokens.matches1(s._const) || this.tokens.matches1(s._enum))
        this.tokens.removeToken()
      let t = this.tokens.identifierName()
      if ((this.tokens.removeToken(), e && !this.isImportsTransformEnabled))
        this.tokens.appendCode("export ")
      if (
        (this.tokens.appendCode(`var ${t}; (function (${t})`),
        this.tokens.copyExpectedToken(s.braceL),
        this.processEnumBody(t),
        this.tokens.copyExpectedToken(s.braceR),
        e && this.isImportsTransformEnabled)
      )
        this.tokens.appendCode(`)(${t} || (exports.${t} = ${t} = {}));`)
      else this.tokens.appendCode(`)(${t} || (${t} = {}));`)
    }
    processEnumBody(e) {
      let t = null
      while (!0) {
        if (this.tokens.matches1(s.braceR)) break
        let { nameStringCode: n, variableName: r } = this.extractEnumKeyInfo(
          this.tokens.currentToken(),
        )
        if (
          (this.tokens.removeInitialToken(),
          this.tokens.matches3(s.eq, s.string, s.comma) ||
            this.tokens.matches3(s.eq, s.string, s.braceR))
        )
          this.processStringLiteralEnumMember(e, n, r)
        else if (this.tokens.matches1(s.eq)) this.processExplicitValueEnumMember(e, n, r)
        else this.processImplicitValueEnumMember(e, n, r, t)
        if (this.tokens.matches1(s.comma)) this.tokens.removeToken()
        if (r != null) t = r
        else t = `${e}[${n}]`
      }
    }
    extractEnumKeyInfo(e) {
      if (e.type === s.name) {
        let t = this.tokens.identifierNameForToken(e)
        return { nameStringCode: `"${t}"`, variableName: Po(t) ? t : null }
      } else if (e.type === s.string) {
        let t = this.tokens.stringValueForToken(e)
        return {
          nameStringCode: this.tokens.code.slice(e.start, e.end),
          variableName: Po(t) ? t : null,
        }
      } else throw Error("Expected name or string at beginning of enum element.")
    }
    processStringLiteralEnumMember(e, t, n) {
      if (n != null)
        (this.tokens.appendCode(`const ${n}`),
          this.tokens.copyToken(),
          this.tokens.copyToken(),
          this.tokens.appendCode(`; ${e}[${t}] = ${n};`))
      else
        (this.tokens.appendCode(`${e}[${t}]`),
          this.tokens.copyToken(),
          this.tokens.copyToken(),
          this.tokens.appendCode(";"))
    }
    processExplicitValueEnumMember(e, t, n) {
      let r = this.tokens.currentToken().rhsEndIndex
      if (r == null) throw Error("Expected rhsEndIndex on enum assign.")
      if (n != null) {
        ;(this.tokens.appendCode(`const ${n}`), this.tokens.copyToken())
        while (this.tokens.currentIndex() < r) this.rootTransformer.processToken()
        this.tokens.appendCode(`; ${e}[${e}[${t}] = ${n}] = ${t};`)
      } else {
        ;(this.tokens.appendCode(`${e}[${e}[${t}]`), this.tokens.copyToken())
        while (this.tokens.currentIndex() < r) this.rootTransformer.processToken()
        this.tokens.appendCode(`] = ${t};`)
      }
    }
    processImplicitValueEnumMember(e, t, n, r) {
      let o = r != null ? `${r} + 1` : "0"
      if (n != null) (this.tokens.appendCode(`const ${n} = ${o}; `), (o = n))
      this.tokens.appendCode(`${e}[${e}[${t}] = ${o}] = ${t};`)
    }
  }
  class Jn {
    __init() {
      this.transformers = []
    }
    __init2() {
      this.generatedVariables = []
    }
    constructor(e, t, n, r) {
      ;(Jn.prototype.__init.call(this),
        Jn.prototype.__init2.call(this),
        (this.nameManager = e.nameManager),
        (this.helperManager = e.helperManager))
      let { tokenProcessor: o, importProcessor: i } = e
      if (
        ((this.tokens = o),
        (this.isImportsTransformEnabled = t.includes("imports")),
        (this.isReactHotLoaderTransformEnabled = t.includes("react-hot-loader")),
        (this.disableESTransforms = Boolean(r.disableESTransforms)),
        !r.disableESTransforms)
      )
        (this.transformers.push(new Io(o, this.nameManager)),
          this.transformers.push(new To(o)),
          this.transformers.push(new Eo(o, this.nameManager)))
      if (t.includes("jsx")) {
        if (r.jsxRuntime !== "preserve")
          this.transformers.push(new xt(this, o, i, this.nameManager, r))
        this.transformers.push(new Ao(this, o, i, r))
      }
      let a = null
      if (t.includes("react-hot-loader")) {
        if (!r.filePath)
          throw Error("filePath is required when using the react-hot-loader transform.")
        ;((a = new Qr(o, r.filePath)), this.transformers.push(a))
      }
      if (t.includes("imports")) {
        if (i === null)
          throw Error("Expected non-null importProcessor with imports transform enabled.")
        this.transformers.push(
          new kn(
            this,
            o,
            i,
            this.nameManager,
            this.helperManager,
            a,
            n,
            Boolean(r.enableLegacyTypeScriptModuleInterop),
            t.includes("typescript"),
            t.includes("flow"),
            Boolean(r.preserveDynamicImport),
            Boolean(r.keepUnusedImports),
          ),
        )
      } else
        this.transformers.push(
          new Ro(
            o,
            this.nameManager,
            this.helperManager,
            a,
            t.includes("typescript"),
            t.includes("flow"),
            Boolean(r.keepUnusedImports),
            r,
          ),
        )
      if (t.includes("flow")) this.transformers.push(new So(this, o, t.includes("imports")))
      if (t.includes("typescript")) this.transformers.push(new Co(this, o, t.includes("imports")))
      if (t.includes("jest")) this.transformers.push(new Kr(this, o, this.nameManager, i))
    }
    transform() {
      ;(this.tokens.reset(), this.processBalancedCode())
      let t = this.isImportsTransformEnabled ? '"use strict";' : ""
      for (let i of this.transformers) t += i.getPrefixCode()
      ;((t += this.helperManager.emitHelpers()),
        (t += this.generatedVariables.map((i) => ` var ${i};`).join("")))
      for (let i of this.transformers) t += i.getHoistedCode()
      let n = ""
      for (let i of this.transformers) n += i.getSuffixCode()
      let r = this.tokens.finish(),
        { code: o } = r
      if (o.startsWith("#!")) {
        let i = o.indexOf(`
`)
        if (i === -1)
          ((i = o.length),
            (o += `
`))
        return {
          code: o.slice(0, i + 1) + t + o.slice(i + 1) + n,
          mappings: this.shiftMappings(r.mappings, t.length),
        }
      } else return { code: t + o + n, mappings: this.shiftMappings(r.mappings, t.length) }
    }
    processBalancedCode() {
      let e = 0,
        t = 0
      while (!this.tokens.isAtEnd()) {
        if (this.tokens.matches1(s.braceL) || this.tokens.matches1(s.dollarBraceL)) e++
        else if (this.tokens.matches1(s.braceR)) {
          if (e === 0) return
          e--
        }
        if (this.tokens.matches1(s.parenL)) t++
        else if (this.tokens.matches1(s.parenR)) {
          if (t === 0) return
          t--
        }
        this.processToken()
      }
    }
    processToken() {
      if (this.tokens.matches1(s._class)) {
        this.processClass()
        return
      }
      for (let e of this.transformers) if (e.process()) return
      this.tokens.copyToken()
    }
    processNamedClass() {
      if (!this.tokens.matches2(s._class, s.name))
        throw Error("Expected identifier for exported class name.")
      let e = this.tokens.identifierNameAtIndex(this.tokens.currentIndex() + 1)
      return (this.processClass(), e)
    }
    processClass() {
      let e = ll(this, this.tokens, this.nameManager, this.disableESTransforms),
        t =
          (e.headerInfo.isExpression || !e.headerInfo.className) &&
          e.staticInitializerNames.length + e.instanceInitializerNames.length > 0,
        n = e.headerInfo.className
      if (t)
        ((n = this.nameManager.claimFreeName("_class")),
          this.generatedVariables.push(n),
          this.tokens.appendCode(` (${n} =`))
      let o = this.tokens.currentToken().contextId
      if (o == null) throw Error("Expected class to have a context ID.")
      this.tokens.copyExpectedToken(s._class)
      while (!this.tokens.matchesContextIdAndLabel(s.braceL, o)) this.processToken()
      this.processClassBody(e, n)
      let i = e.staticInitializerNames.map((a) => `${n}.${a}()`)
      if (t) this.tokens.appendCode(`, ${i.map((a) => `${a}, `).join("")}${n})`)
      else if (e.staticInitializerNames.length > 0)
        this.tokens.appendCode(` ${i.map((a) => `${a};`).join(" ")}`)
    }
    processClassBody(e, t) {
      let {
          headerInfo: n,
          constructorInsertPos: r,
          constructorInitializerStatements: o,
          fields: i,
          instanceInitializerNames: a,
          rangesToRemove: l,
        } = e,
        c = 0,
        p = 0,
        f = this.tokens.currentToken().contextId
      if (f == null) throw Error("Expected non-null context ID on class.")
      if ((this.tokens.copyExpectedToken(s.braceL), this.isReactHotLoaderTransformEnabled))
        this.tokens.appendCode(
          "__reactstandin__regenerateByEval(key, code) {this[key] = eval(code);}",
        )
      let h = o.length + a.length > 0
      if (r === null && h) {
        let y = this.makeConstructorInitCode(o, a, t)
        if (n.hasSuperclass) {
          let g = this.nameManager.claimFreeName("args")
          this.tokens.appendCode(`constructor(...${g}) { super(...${g}); ${y}; }`)
        } else this.tokens.appendCode(`constructor() { ${y}; }`)
      }
      while (!this.tokens.matchesContextIdAndLabel(s.braceR, f))
        if (c < i.length && this.tokens.currentIndex() === i[c].start) {
          let y = !1
          if (this.tokens.matches1(s.bracketL))
            this.tokens.copyTokenWithPrefix(`${i[c].initializerName}() {this`)
          else if (this.tokens.matches1(s.string) || this.tokens.matches1(s.num))
            (this.tokens.copyTokenWithPrefix(`${i[c].initializerName}() {this[`), (y = !0))
          else this.tokens.copyTokenWithPrefix(`${i[c].initializerName}() {this.`)
          while (this.tokens.currentIndex() < i[c].end) {
            if (y && this.tokens.currentIndex() === i[c].equalsIndex) this.tokens.appendCode("]")
            this.processToken()
          }
          ;(this.tokens.appendCode("}"), c++)
        } else if (p < l.length && this.tokens.currentIndex() >= l[p].start) {
          if (this.tokens.currentIndex() < l[p].end) this.tokens.removeInitialToken()
          while (this.tokens.currentIndex() < l[p].end) this.tokens.removeToken()
          p++
        } else if (this.tokens.currentIndex() === r) {
          if ((this.tokens.copyToken(), h))
            this.tokens.appendCode(`;${this.makeConstructorInitCode(o, a, t)};`)
          this.processToken()
        } else this.processToken()
      this.tokens.copyExpectedToken(s.braceR)
    }
    makeConstructorInitCode(e, t, n) {
      return [...e, ...t.map((r) => `${n}.prototype.${r}.call(this)`)].join(";")
    }
    processPossibleArrowParamEnd() {
      if (this.tokens.matches2(s.parenR, s.colon) && this.tokens.tokenAtRelativeIndex(1).isType) {
        let e = this.tokens.currentIndex() + 1
        while (this.tokens.tokens[e].isType) e++
        if (this.tokens.matches1AtIndex(e, s.arrow)) {
          this.tokens.removeInitialToken()
          while (this.tokens.currentIndex() < e) this.tokens.removeToken()
          return (this.tokens.replaceTokenTrimmingLeftWhitespace(") =>"), !0)
        }
      }
      return !1
    }
    processPossibleAsyncArrowWithTypeParams() {
      if (!this.tokens.matchesContextual(m._async) && !this.tokens.matches1(s._async)) return !1
      let e = this.tokens.tokenAtRelativeIndex(1)
      if (e.type !== s.lessThan || !e.isType) return !1
      let t = this.tokens.currentIndex() + 1
      while (this.tokens.tokens[t].isType) t++
      if (this.tokens.matches1AtIndex(t, s.parenL)) {
        ;(this.tokens.replaceToken("async ("), this.tokens.removeInitialToken())
        while (this.tokens.currentIndex() < t) this.tokens.removeToken()
        return (this.tokens.removeToken(), this.processBalancedCode(), this.processToken(), !0)
      }
      return !1
    }
    processPossibleTypeRange() {
      if (this.tokens.currentToken().isType) {
        this.tokens.removeInitialToken()
        while (this.tokens.currentToken().isType) this.tokens.removeToken()
        return !0
      }
      return !1
    }
    shiftMappings(e, t) {
      for (let n = 0; n < e.length; n++) {
        let r = e[n]
        if (r !== void 0) e[n] = r + t
      }
      return e
    }
  }
  var R_ = Zr(yk())
  function cl(e) {
    let t = new Set()
    for (let n = 0; n < e.tokens.length; n++)
      if (e.matches1AtIndex(n, s._import) && !e.matches3AtIndex(n, s._import, s.name, s.eq))
        S_(e, n, t)
    return t
  }
  function S_(e, t, n) {
    if ((t++, e.matches1AtIndex(t, s.parenL))) return
    if (e.matches1AtIndex(t, s.name)) {
      if ((n.add(e.identifierNameAtIndex(t)), t++, e.matches1AtIndex(t, s.comma))) t++
    }
    if (e.matches1AtIndex(t, s.star)) ((t += 2), n.add(e.identifierNameAtIndex(t)), t++)
    if (e.matches1AtIndex(t, s.braceL)) (t++, __(e, t, n))
  }
  function __(e, t, n) {
    while (!0) {
      if (e.matches1AtIndex(t, s.braceR)) return
      let r = nt(e, t)
      if (((t = r.endIndex), !r.isType)) n.add(r.rightName)
      if (e.matches2AtIndex(t, s.comma, s.braceR)) return
      else if (e.matches1AtIndex(t, s.braceR)) return
      else if (e.matches1AtIndex(t, s.comma)) t++
      else throw Error(`Unexpected token: ${JSON.stringify(e.tokens[t])}`)
    }
  }
  function gk(e, t) {
    Ny(t)
    try {
      let n = T_(e, t),
        o = new Jn(n, t.transforms, Boolean(t.enableLegacyBabel5ModuleInterop), t).transform(),
        i = { code: o.code }
      if (t.sourceMapOptions) {
        if (!t.filePath) throw Error("filePath must be specified when generating a source map.")
        i = { ...i, sourceMap: mu(o, t.filePath, t.sourceMapOptions, e, n.tokenProcessor.tokens) }
      }
      return i
    } catch (n) {
      if (t.filePath) n.message = `Error transforming ${t.filePath}: ${n.message}`
      throw n
    }
  }
  function T_(e, t) {
    let n = t.transforms.includes("jsx"),
      r = t.transforms.includes("typescript"),
      o = t.transforms.includes("flow"),
      i = t.disableESTransforms === !0,
      a = fk(e, n, r, o),
      { tokens: l, scopes: c } = a,
      p = new Cr(e, l),
      f = new Pr(p),
      h = new gn(e, l, o, i, f),
      y = Boolean(t.enableLegacyTypeScriptModuleInterop),
      g = null
    if (t.transforms.includes("imports")) {
      if (
        ((g = new bt(
          p,
          h,
          y,
          t,
          t.transforms.includes("typescript"),
          Boolean(t.keepUnusedImports),
          f,
        )),
        g.preprocessTokens(),
        Ys(h, c, g.getGlobalNames()),
        t.transforms.includes("typescript") && !t.keepUnusedImports)
      )
        g.pruneTypeOnlyImports()
    } else if (t.transforms.includes("typescript") && !t.keepUnusedImports) Ys(h, c, cl(h))
    return { tokenProcessor: h, scopes: c, nameManager: p, importProcessor: g, helperManager: f }
  }
  var pl = 2e5,
    Bo = 200,
    fl = 2e3
  class ot extends Error {
    failure
    constructor(e) {
      ;(super(e.message), (this.failure = e))
    }
  }
  var E_ = ["log", "info", "warn", "error", "debug"]
  function I_(e) {
    if (typeof e === "string") return e
    if (e instanceof Error) return e.stack ?? `${e.name}: ${e.message}`
    if (typeof e === "function") return `[Function ${e.name || "anonymous"}]`
    try {
      return JSON.stringify(e, (t, n) => (typeof n === "bigint" ? `${n}n` : n), 2) ?? String(e)
    } catch {
      return String(e)
    }
  }
  function dl() {
    let e = [],
      t =
        (r) =>
        (...o) => {
          if (e.length === Bo) e.push({ level: "warn", text: `Output stopped after ${Bo} lines.` })
          if (e.length > Bo) return
          let i = o.map(I_).join(" ")
          e.push({ level: r, text: i.length > fl ? `${i.slice(0, fl)}…` : i })
        }
    return {
      console: Object.fromEntries(E_.map((r) => [r, t(r)])),
      drain() {
        let r = e
        return ((e = []), r)
      },
    }
  }
  function A_(e, t, n) {
    let r = t.split("/").slice(0, -1)
    for (let a of n.split("/"))
      if (a === "..") r.pop()
      else if (a !== "." && a !== "") r.push(a)
    let o = r.join("/")
    return [o, `${o}.ts`, o.replace(/\.js$/, ".ts"), `${o}/index.ts`].find((a) =>
      Object.hasOwn(e.files, a),
    )
  }
  function P_(e, t) {
    try {
      return gk(t, { transforms: ["typescript", "imports"], filePath: e }).code
    } catch (n) {
      let r = n.loc,
        o = n instanceof Error ? n.message : String(n)
      throw new ot({
        phase: "compile",
        message: o.replace(/^Error transforming [^:]+: /, "").replace(/ \(\d+:\d+\)$/, ""),
        file: e,
        ...(r?.line ? { line: r.line } : {}),
      })
    }
  }
  function C_(e, t) {
    let n = e instanceof Error ? (e.stack ?? "") : "",
      r = new RegExp(`playground:///${t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}:(\\d+)`).exec(n)
    return r ? Math.max(1, Number(r[1]) - 2) : void 0
  }
  function O_(e, t, n) {
    if (!Object.hasOwn(e.files, e.entry))
      throw new ot({ phase: "load", message: `The project has no ${e.entry}.` })
    let r = new Map(),
      o = (c) => {
        let p = r.get(c)
        if (p) return p.exports
        let f = { exports: {} }
        r.set(c, f)
        let h = (g) => {
            if (g.startsWith(".")) {
              let x = A_(e, c, g)
              if (!x)
                throw new ot({
                  phase: "load",
                  message: `${c} imports "${g}", which is not a file in this project.`,
                  file: c,
                })
              return o(x)
            }
            if (Object.hasOwn(t, g)) return t[g]
            throw new ot({
              phase: "load",
              message: `"${g}" is not available in the playground. It can import: ${Object.keys(t).join(", ")}.`,
              file: c,
            })
          },
          y = P_(c, e.files[c])
        try {
          Function(
            "require",
            "module",
            "exports",
            "console",
            `${y}
//# sourceURL=playground:///${c}`,
          )(h, f, f.exports, n)
        } catch (g) {
          if (g instanceof ot) throw g
          let x = C_(g, c)
          throw new ot({
            phase: "load",
            message: g instanceof Error ? `${g.name}: ${g.message}` : String(g),
            file: c,
            ...(x ? { line: x } : {}),
          })
        }
        return f.exports
      },
      i = o(e.entry),
      a = i.default ?? i.app ?? i.api
    if (typeof a?.fetch !== "function")
      throw new ot({
        phase: "load",
        message:
          `${e.entry} does not export an app. ` +
          "End it with `export default new Bunny()…` so the playground can call `app.fetch()`.",
        file: e.entry,
      })
    let l = []
    try {
      l = (a.routeList ?? []).map((c) => ({ method: c.method, path: c.path }))
    } catch (c) {
      throw new ot({
        phase: "load",
        message: c instanceof Error ? c.message : String(c),
        file: e.entry,
      })
    }
    return { app: a, routes: l }
  }
  var B_ =
      /^(text\/|application\/(json|[\w.+-]*\+json|xml|[\w.+-]*\+xml|javascript|x-www-form-urlencoded))/i,
    N_ = "http://playground.local"
  async function D_(e, t) {
    let n = t.method.toUpperCase(),
      r = t.body !== void 0 && t.body !== "" && n !== "GET" && n !== "HEAD",
      o = t.path.startsWith("/") ? t.path : `/${t.path}`,
      i = performance.now(),
      a = await e.fetch(
        new Request(`${N_}${o}`, { method: n, headers: t.headers, ...(r ? { body: t.body } : {}) }),
      ),
      l = new Uint8Array(await a.arrayBuffer()),
      c = Math.round((performance.now() - i) * 100) / 100,
      p = a.headers.get("content-type") ?? "",
      f = l.byteLength > 0 && p !== "" && !B_.test(p),
      h = l.byteLength > pl,
      y = []
    a.headers.forEach((g, x) => {
      if (x !== "set-cookie") y.push([x, g])
    })
    for (let g of a.headers.getSetCookie()) y.push(["set-cookie", g])
    return {
      status: a.status,
      statusText: a.statusText,
      headers: y,
      body: f ? "" : new TextDecoder().decode(h ? l.subarray(0, pl) : l),
      bodyBytes: l.byteLength,
      truncated: h,
      binary: f,
      durationMs: c,
    }
  }
  function kk(e, t) {
    if (e instanceof ot) return e.failure
    return { phase: t, message: e instanceof Error ? `${e.name}: ${e.message}` : String(e) }
  }
  function xk(e, t = dl()) {
    let n = "",
      r
    return async function (i, a, l) {
      let c = JSON.stringify(i)
      if (l || c !== n || !r) {
        ;((r = void 0), (n = c))
        try {
          r = O_(i, e, t.console)
        } catch (f) {
          return { outcomes: [{ ok: !1, error: kk(f, "load"), logs: t.drain() }], routes: [] }
        }
      }
      let p = []
      for (let f of a)
        try {
          let h = await D_(r.app, f)
          p.push({ ok: !0, response: h, logs: t.drain() })
        } catch (h) {
          p.push({ ok: !1, error: kk(h, "request"), logs: t.drain() })
        }
      return { outcomes: p, routes: r.routes }
    }
  }
  var wk = dl()
  Object.assign(console, wk.console)
  var L_ = xk(Fm, wk),
    bk = globalThis
  bk.onmessage = (e) => {
    let { id: t, project: n, requests: r, fresh: o } = e.data
    L_(n, r, o).then((i) => bk.postMessage({ type: "result", id: t, ...i }))
  }
})()
