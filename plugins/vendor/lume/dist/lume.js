import { reactive as J, inject as se, defineComponent as f, computed as x, withDirectives as R, openBlock as o, createElementBlock as i, normalizeClass as b, renderSlot as h, unref as C, useModel as w, toDisplayString as r, createCommentVNode as p, createElementVNode as c, vModelDynamic as re, mergeModels as A, vModelText as Q, createTextVNode as B, Fragment as T, renderList as L, ref as M, onMounted as K, nextTick as X, onBeforeUnmount as S, watch as U, normalizeStyle as V, vModelSelect as me, provide as pe, createBlock as N, Teleport as F, createVNode as O, Transition as z, withCtx as P, withModifiers as q, useSlots as fe, TransitionGroup as ve } from "vue";
const _e = {
  select: 8,
  tap: 15,
  confirm: 25,
  long: 10,
  success: [10, 40, 20],
  warning: [20, 60, 20],
  error: [30, 50, 30, 50, 30]
};
let ae = !0;
function he(e) {
  ae = e;
}
function be() {
  return typeof navigator != "undefined" && /Android/i.test(navigator.userAgent);
}
function ye() {
  return typeof navigator != "undefined" && typeof navigator.vibrate == "function" && be();
}
function g(e = "tap") {
  if (!(!ae || !ye()))
    try {
      navigator.vibrate(_e[e]);
    } catch {
    }
}
const ne = {
  theme: "auto",
  glass: !0,
  blur: 20,
  motion: "spring",
  haptics: "auto",
  radius: 14
}, $e = ["primary", "danger", "success", "warning"], ge = /* @__PURE__ */ new Set(["primary", "danger", "success"]), ke = {
  primary: "onPrimary",
  danger: "onDanger",
  success: "onSuccess",
  warning: "onWarning"
};
function oe(e) {
  const t = e.trim().replace("#", ""), l = t.length === 3 ? t.split("").map((u) => u + u).join("") : t;
  if (!/^[0-9a-fA-F]{6}$/.test(l)) return 255;
  const s = parseInt(l.slice(0, 2), 16), a = parseInt(l.slice(2, 4), 16), n = parseInt(l.slice(4, 6), 16);
  return (s * 299 + a * 587 + n * 114) / 1e3;
}
function we(e) {
  return oe(e) >= 150 ? "#1a1a1a" : "#ffffff";
}
const ie = Symbol("lume");
let j = null, te = !1;
function Z(e) {
  var a;
  if (j = e, typeof document == "undefined") return;
  const t = document.documentElement;
  t.classList.add("lume"), t.classList.toggle("lume-glass", e.glass), t.classList.toggle("lume-motion", e.motion !== "none"), t.classList.toggle("lume-motion-soft", e.motion === "soft"), t.style.setProperty("--lume-blur", `${e.blur}px`), t.style.setProperty("--lume-radius", `${e.radius}px`), e.glassRatio != null && t.style.setProperty("--lume-glass-ratio", `${Math.round(e.glassRatio * 100)}%`), e.blurStrong != null && t.style.setProperty("--lume-glass-blur-strong", `${e.blurStrong}px`);
  const l = e.theme === "auto" ? !!((a = window.matchMedia) != null && a.call(window, "(prefers-color-scheme: dark)").matches) : e.theme === "dark";
  t.classList.toggle("dark", l);
  const s = getComputedStyle(t);
  for (const n of $e) {
    const u = e[n];
    u ? t.style.setProperty(`--lume-${n}`, u) : t.style.removeProperty(`--lume-${n}`);
    const d = e[ke[n]];
    if (d) {
      t.style.setProperty(`--lume-on-${n}`, d);
      continue;
    }
    const m = (u != null ? u : s.getPropertyValue(`--lume-${n}`)).trim();
    if (m) {
      const _ = ge.has(n) && oe(m) < 190 ? "#ffffff" : we(m);
      t.style.setProperty(`--lume-on-${n}`, _);
    }
  }
  he(e.haptics !== "off"), e.theme === "auto" && !te && typeof window != "undefined" && window.matchMedia && (te = !0, window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
    j && j.theme === "auto" && Z(j);
  }));
}
function ue(e) {
  const t = J(e);
  return {
    install() {
    },
    config: t,
    set(l) {
      Object.assign(t, l), Z(t);
    }
  };
}
const Ae = ue({ ...ne });
function rs(e = {}) {
  const t = ue({ ...ne, ...e });
  return Z(t.config), t.install = (l) => {
    l.provide(ie, t);
  }, t;
}
function W() {
  return se(ie, Ae);
}
let H = 0, de = "";
function Y() {
  if (typeof document == "undefined" || (H++, H > 1)) return;
  const e = document.documentElement, t = Math.max(0, window.innerWidth - e.clientWidth);
  de = document.body.style.paddingRight, t > 0 && (document.body.style.paddingRight = `${t}px`), e.style.setProperty("--lume-scrollbar-width", `${t}px`), e.classList.add("lume-scroll-lock");
}
function I() {
  typeof document != "undefined" && H !== 0 && (H--, !(H > 0) && (document.documentElement.classList.remove("lume-scroll-lock"), document.body.style.paddingRight = de));
}
function ms() {
  return H > 0;
}
const ee = {
  mounted(e) {
    e.classList.add("lume-ripple-root");
    const t = () => {
      const a = e._lumeWave;
      a && (e._lumeWave = null, a.classList.remove("lume-ripple-spread"), a.classList.add("lume-ripple-fade"), window.setTimeout(() => a.remove(), 320));
    }, l = (a) => {
      var k;
      if (e.hasAttribute("disabled")) return;
      const n = (k = a.target) == null ? void 0 : k.closest(
        "button, a, input, select, textarea, [data-lume-no-ripple]"
      );
      if (n && n !== e) return;
      e._lumeWave && (e._lumeWave.remove(), e._lumeWave = null);
      const u = e.getBoundingClientRect(), d = a.clientX - u.left, m = a.clientY - u.top, _ = Math.max(
        Math.hypot(d, m),
        Math.hypot(u.width - d, m),
        Math.hypot(d, u.height - m),
        Math.hypot(u.width - d, u.height - m)
      ), $ = _ * 2, y = document.createElement("span");
      y.className = "lume-ripple-wave", y.style.width = `${$}px`, y.style.height = `${$}px`, y.style.left = `${d - _}px`, y.style.top = `${m - _}px`, e.appendChild(y), e._lumeWave = y, requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          e._lumeWave === y && y.classList.add("lume-ripple-spread");
        });
      });
    }, s = () => t();
    e._lumeRippleDown = l, e._lumeRippleUp = s, e.addEventListener("pointerdown", l), window.addEventListener("pointerup", s), window.addEventListener("pointercancel", s);
  },
  unmounted(e) {
    var t;
    e._lumeRippleDown && e.removeEventListener("pointerdown", e._lumeRippleDown), e._lumeRippleUp && (window.removeEventListener("pointerup", e._lumeRippleUp), window.removeEventListener("pointercancel", e._lumeRippleUp)), (t = e._lumeWave) == null || t.remove(), e._lumeWave = null;
  }
}, le = 8, ps = {
  mounted(e, t) {
    let l = 0, s = 0, a = !1, n = !1;
    const u = () => e.hasAttribute("disabled") || e.getAttribute("aria-disabled") === "true", d = (y) => {
      u() || (l = y.clientX, s = y.clientY, a = !1, n = !0);
    }, m = (y) => {
      n && (Math.abs(y.clientX - l) > le || Math.abs(y.clientY - s) > le) && (a = !0);
    }, _ = (y) => {
      if (!n || (n = !1, a || u())) return;
      const k = (D) => {
        D.stopPropagation(), D.preventDefault();
      };
      window.addEventListener("click", k, { capture: !0, once: !0 }), window.setTimeout(() => window.removeEventListener("click", k, !0), 350), t.value(y);
    }, $ = () => {
      n = !1;
    };
    e._lumeTapDown = d, e._lumeTapMove = m, e._lumeTapUp = _, e._lumeTapCancel = $, e.addEventListener("pointerdown", d), e.addEventListener("pointerup", _), e.addEventListener("pointercancel", $), window.addEventListener("pointermove", m, { passive: !0 });
  },
  unmounted(e) {
    e._lumeTapDown && e.removeEventListener("pointerdown", e._lumeTapDown), e._lumeTapUp && e.removeEventListener("pointerup", e._lumeTapUp), e._lumeTapCancel && e.removeEventListener("pointercancel", e._lumeTapCancel), e._lumeTapMove && window.removeEventListener("pointermove", e._lumeTapMove);
  }
}, G = J([]);
let xe = 1;
function fs(e, t = {}) {
  var s, a;
  const l = {
    id: xe++,
    text: e,
    type: (s = t.type) != null ? s : "info",
    duration: (a = t.duration) != null ? a : 2200
  };
  return G.push(l), l.duration > 0 && setTimeout(() => Be(l.id), l.duration), l.id;
}
function Be(e) {
  const t = G.findIndex((l) => l.id === e);
  t >= 0 && G.splice(t, 1);
}
const E = J([]);
function Ce(e = {}) {
  return new Promise((t) => {
    E.push({ kind: "alert", title: e.title, message: e.message, okText: e.okText, resolve: t });
  });
}
function vs(e) {
  return new Promise((t) => {
    E.push({ kind: "confirm", steps: [e], index: 0, resolve: t });
  });
}
function _s(e, t) {
  return new Promise((l) => {
    E.push({ kind: "confirm", steps: [e, t], index: 0, resolve: l });
  });
}
function hs(e) {
  return new Promise((t) => {
    E.push({ kind: "confirm", steps: e.slice(), index: 0, resolve: t });
  });
}
const Ie = ["disabled"], Te = /* @__PURE__ */ f({
  __name: "AppButton",
  props: {
    variant: { default: "default" },
    size: { default: "md" },
    block: { type: Boolean, default: !1 },
    disabled: { type: Boolean, default: !1 },
    haptic: { default: "auto" },
    glass: { type: Boolean }
  },
  emits: ["click"],
  setup(e, { emit: t }) {
    const l = e, s = t, a = W(), n = {
      primary: "confirm",
      default: "tap",
      danger: "select",
      ghost: "tap"
    }, u = x(() => {
      var m;
      return [
        "lume-btn",
        `lume-btn--${l.variant}`,
        `lume-btn--${l.size}`,
        {
          "lume-btn--block": l.block,
          "lume-btn--disabled": l.disabled,
          "lume-btn--glass": (m = l.glass) != null ? m : a.config.glass
        }
      ];
    });
    function d(m) {
      var _;
      l.disabled || (l.haptic !== "none" && g(l.haptic === "auto" ? (_ = n[l.variant]) != null ? _ : "tap" : l.haptic), s("click", m));
    }
    return (m, _) => R((o(), i("button", {
      type: "button",
      class: b(u.value),
      disabled: e.disabled,
      onClick: d
    }, [
      h(m.$slots, "default", {}, void 0, !0)
    ], 10, Ie)), [
      [C(ee)]
    ]);
  }
}), v = (e, t) => {
  const l = e.__vccOpts || e;
  for (const [s, a] of t)
    l[s] = a;
  return l;
}, bs = /* @__PURE__ */ v(Te, [["__scopeId", "data-v-6bb83549"]]), Le = { class: "lume-field" }, Ve = {
  key: 0,
  class: "lume-field__label"
}, Ee = ["type", "placeholder", "disabled"], Me = /* @__PURE__ */ f({
  __name: "AppInput",
  props: /* @__PURE__ */ A({
    label: {},
    type: { default: "text" },
    placeholder: {},
    disabled: { type: Boolean, default: !1 }
  }, {
    modelValue: { default: "" },
    modelModifiers: {}
  }),
  emits: ["update:modelValue"],
  setup(e) {
    const t = w(e, "modelValue");
    return (l, s) => (o(), i("label", Le, [
      e.label ? (o(), i("span", Ve, r(e.label), 1)) : p("", !0),
      R(c("input", {
        "onUpdate:modelValue": s[0] || (s[0] = (a) => t.value = a),
        class: "lume-field__input",
        type: e.type,
        placeholder: e.placeholder,
        disabled: e.disabled
      }, null, 8, Ee), [
        [re, t.value]
      ])
    ]));
  }
}), ys = /* @__PURE__ */ v(Me, [["__scopeId", "data-v-e7ca8576"]]), Se = { class: "lume-textarea-field" }, Oe = {
  key: 0,
  class: "lume-textarea-field__label"
}, Pe = ["rows", "placeholder", "disabled"], De = /* @__PURE__ */ f({
  __name: "AppTextarea",
  props: /* @__PURE__ */ A({
    label: {},
    placeholder: {},
    rows: { default: 3 },
    disabled: { type: Boolean, default: !1 }
  }, {
    modelValue: { default: "" },
    modelModifiers: {}
  }),
  emits: ["update:modelValue"],
  setup(e) {
    const t = w(e, "modelValue");
    return (l, s) => (o(), i("label", Se, [
      e.label ? (o(), i("span", Oe, r(e.label), 1)) : p("", !0),
      R(c("textarea", {
        "onUpdate:modelValue": s[0] || (s[0] = (a) => t.value = a),
        class: "lume-textarea",
        rows: e.rows,
        placeholder: e.placeholder,
        disabled: e.disabled
      }, null, 8, Pe), [
        [Q, t.value]
      ])
    ]));
  }
}), $s = /* @__PURE__ */ v(De, [["__scopeId", "data-v-905dde43"]]), Re = ["aria-checked", "disabled"], ze = /* @__PURE__ */ f({
  __name: "AppSwitch",
  props: /* @__PURE__ */ A({
    disabled: { type: Boolean, default: !1 }
  }, {
    modelValue: { type: Boolean, default: !1 },
    modelModifiers: {}
  }),
  emits: ["update:modelValue"],
  setup(e) {
    const t = e, l = w(e, "modelValue");
    function s() {
      t.disabled || (l.value = !l.value, g("select"));
    }
    return (a, n) => (o(), i("button", {
      type: "button",
      role: "switch",
      "aria-checked": l.value,
      disabled: e.disabled,
      class: b(["lume-switch", { "lume-switch--on": l.value }]),
      onClick: s
    }, [...n[0] || (n[0] = [
      c("span", { class: "lume-switch__dot" }, null, -1)
    ])], 10, Re));
  }
}), gs = /* @__PURE__ */ v(ze, [["__scopeId", "data-v-b0140b8d"]]), We = ["aria-checked", "disabled"], Ue = {
  key: 0,
  class: "lume-check__label"
}, Ne = /* @__PURE__ */ f({
  __name: "AppCheckbox",
  props: /* @__PURE__ */ A({
    label: {},
    disabled: { type: Boolean, default: !1 }
  }, {
    modelValue: { type: Boolean, default: !1 },
    modelModifiers: {}
  }),
  emits: ["update:modelValue"],
  setup(e) {
    const t = e, l = w(e, "modelValue");
    function s() {
      t.disabled || (l.value = !l.value, g("select"));
    }
    return (a, n) => (o(), i("button", {
      type: "button",
      role: "checkbox",
      "aria-checked": l.value,
      disabled: e.disabled,
      class: "lume-check",
      onClick: s
    }, [
      c("span", {
        class: b(["lume-check__box", { "lume-check__box--on": l.value }])
      }, [...n[0] || (n[0] = [
        c("svg", {
          viewBox: "0 0 16 16",
          width: "12",
          height: "12",
          "aria-hidden": "true"
        }, [
          c("path", {
            d: "M3 8.5l3 3 7-7",
            fill: "none",
            stroke: "currentColor",
            "stroke-width": "2",
            "stroke-linecap": "round",
            "stroke-linejoin": "round"
          })
        ], -1)
      ])], 2),
      e.label || a.$slots.default ? (o(), i("span", Ue, [
        h(a.$slots, "default", {}, () => [
          B(r(e.label), 1)
        ], !0)
      ])) : p("", !0)
    ], 8, We));
  }
}), ks = /* @__PURE__ */ v(Ne, [["__scopeId", "data-v-f295459d"]]), Fe = {
  class: "lume-radio-group",
  role: "radiogroup"
}, He = ["aria-checked", "disabled", "onClick"], qe = /* @__PURE__ */ f({
  __name: "AppRadioGroup",
  props: /* @__PURE__ */ A({
    options: { default: () => [] },
    disabled: { type: Boolean }
  }, {
    modelValue: { default: "" },
    modelModifiers: {}
  }),
  emits: ["update:modelValue"],
  setup(e) {
    const t = w(e, "modelValue");
    function l(s) {
      t.value = s, g("select");
    }
    return (s, a) => (o(), i("div", Fe, [
      (o(!0), i(T, null, L(e.options, (n) => (o(), i("button", {
        key: n.value,
        type: "button",
        role: "radio",
        "aria-checked": t.value === n.value,
        class: "lume-radio",
        disabled: e.disabled,
        onClick: (u) => l(n.value)
      }, [
        c("span", {
          class: b(["lume-radio__dot", { "lume-radio__dot--on": t.value === n.value }])
        }, null, 2),
        c("span", null, r(n.label), 1)
      ], 8, He))), 128))
    ]));
  }
}), ws = /* @__PURE__ */ v(qe, [["__scopeId", "data-v-51a65f91"]]), Ye = {
  class: "lume-seg",
  role: "tablist"
}, je = ["aria-selected", "disabled", "onClick"], Xe = /* @__PURE__ */ f({
  __name: "AppSegmented",
  props: /* @__PURE__ */ A({
    options: { default: () => [] },
    disabled: { type: Boolean, default: !1 }
  }, {
    modelValue: { default: "" },
    modelModifiers: {}
  }),
  emits: ["update:modelValue"],
  setup(e) {
    const t = e, l = w(e, "modelValue"), s = M([]), a = M({ left: 0, width: 0 });
    function n(m, _) {
      m instanceof HTMLElement && (s.value[_] = m);
    }
    function u() {
      const m = t.options.findIndex(($) => $.value === l.value), _ = s.value[m];
      a.value = _ ? { left: _.offsetLeft, width: _.offsetWidth } : { left: 0, width: 0 };
    }
    K(async () => {
      await X(), u(), window.addEventListener("resize", u);
    }), S(() => window.removeEventListener("resize", u)), U(
      [() => l.value, () => t.options],
      async () => {
        await X(), u();
      },
      { deep: !0 }
    );
    function d(m) {
      t.disabled || (l.value = m, g("select"));
    }
    return (m, _) => (o(), i("div", Ye, [
      c("span", {
        class: "lume-seg__thumb",
        style: V({ transform: `translateX(${a.value.left}px)`, width: `${a.value.width}px` })
      }, null, 4),
      (o(!0), i(T, null, L(e.options, ($, y) => (o(), i("button", {
        key: $.value,
        ref_for: !0,
        ref: (k) => n(k, y),
        type: "button",
        role: "tab",
        "aria-selected": l.value === $.value,
        class: b(["lume-seg__item", { "lume-seg__item--on": l.value === $.value }]),
        disabled: e.disabled,
        onClick: (k) => d($.value)
      }, r($.label), 11, je))), 128))
    ]));
  }
}), As = /* @__PURE__ */ v(Xe, [["__scopeId", "data-v-965a7705"]]), Ge = { class: "lume-select-field" }, Ke = {
  key: 0,
  class: "lume-select-field__label"
}, Je = ["disabled"], Qe = {
  value: "",
  disabled: ""
}, Ze = ["value"], et = /* @__PURE__ */ f({
  __name: "AppSelect",
  props: /* @__PURE__ */ A({
    label: {},
    options: { default: () => [] },
    placeholder: { default: "请选择" },
    disabled: { type: Boolean, default: !1 }
  }, {
    modelValue: { default: "" },
    modelModifiers: {}
  }),
  emits: ["update:modelValue"],
  setup(e) {
    const t = w(e, "modelValue");
    return (l, s) => (o(), i("label", Ge, [
      e.label ? (o(), i("span", Ke, r(e.label), 1)) : p("", !0),
      R(c("select", {
        "onUpdate:modelValue": s[0] || (s[0] = (a) => t.value = a),
        class: "lume-select",
        disabled: e.disabled
      }, [
        c("option", Qe, r(e.placeholder), 1),
        (o(!0), i(T, null, L(e.options, (a) => (o(), i("option", {
          key: a.value,
          value: a.value
        }, r(a.label), 9, Ze))), 128))
      ], 8, Je), [
        [me, t.value]
      ])
    ]));
  }
}), xs = /* @__PURE__ */ v(et, [["__scopeId", "data-v-fc1d332f"]]), tt = ["min", "max", "step", "disabled"], lt = {
  key: 0,
  class: "lume-slider__value"
}, st = /* @__PURE__ */ f({
  __name: "AppSlider",
  props: /* @__PURE__ */ A({
    min: { default: 0 },
    max: { default: 100 },
    step: { default: 1 },
    showValue: { type: Boolean, default: !0 },
    disabled: { type: Boolean, default: !1 }
  }, {
    modelValue: { default: 0 },
    modelModifiers: {}
  }),
  emits: ["update:modelValue"],
  setup(e) {
    const t = e, l = w(e, "modelValue"), s = x(
      () => Math.max(0, Math.min(100, (l.value - t.min) / (t.max - t.min || 1) * 100))
    );
    return (a, n) => (o(), i("div", {
      class: b(["lume-slider", { "lume-slider--disabled": e.disabled }])
    }, [
      R(c("input", {
        "onUpdate:modelValue": n[0] || (n[0] = (u) => l.value = u),
        class: "lume-slider__input",
        type: "range",
        min: e.min,
        max: e.max,
        step: e.step,
        disabled: e.disabled,
        style: V({ "--lume-slider-pct": `${s.value}%` })
      }, null, 12, tt), [
        [
          Q,
          l.value,
          void 0,
          { number: !0 }
        ]
      ]),
      e.showValue ? (o(), i("span", lt, r(l.value), 1)) : p("", !0)
    ], 2));
  }
}), Bs = /* @__PURE__ */ v(st, [["__scopeId", "data-v-62be7ccc"]]), at = ["disabled"], nt = { class: "lume-stepper__val" }, ot = ["disabled"], it = /* @__PURE__ */ f({
  __name: "AppStepper",
  props: /* @__PURE__ */ A({
    min: { default: 0 },
    max: { default: 99 },
    step: { default: 1 },
    disabled: { type: Boolean, default: !1 }
  }, {
    modelValue: { default: 0 },
    modelModifiers: {}
  }),
  emits: ["update:modelValue"],
  setup(e) {
    const t = e, l = w(e, "modelValue");
    function s() {
      t.disabled || l.value <= t.min || (l.value = Math.max(t.min, l.value - t.step), g("select"));
    }
    function a() {
      t.disabled || l.value >= t.max || (l.value = Math.min(t.max, l.value + t.step), g("select"));
    }
    return (n, u) => (o(), i("div", {
      class: b(["lume-stepper", { "lume-stepper--disabled": e.disabled }])
    }, [
      c("button", {
        class: "lume-stepper__btn",
        type: "button",
        "aria-label": "减少",
        disabled: e.disabled || l.value <= e.min,
        onClick: s
      }, " − ", 8, at),
      c("span", nt, r(l.value), 1),
      c("button", {
        class: "lume-stepper__btn",
        type: "button",
        "aria-label": "增加",
        disabled: e.disabled || l.value >= e.max,
        onClick: a
      }, " + ", 8, ot)
    ], 2));
  }
}), Cs = /* @__PURE__ */ v(it, [["__scopeId", "data-v-64247058"]]), ut = ["aria-valuenow"], dt = ["aria-label", "disabled", "onClick"], ct = /* @__PURE__ */ f({
  __name: "AppRate",
  props: /* @__PURE__ */ A({
    count: { default: 5 },
    disabled: { type: Boolean, default: !1 },
    allowClear: { type: Boolean, default: !0 }
  }, {
    modelValue: { default: 0 },
    modelModifiers: {}
  }),
  emits: ["update:modelValue"],
  setup(e) {
    const t = e, l = w(e, "modelValue");
    function s(a) {
      t.disabled || (l.value = t.allowClear && l.value === a ? 0 : a, g("select"));
    }
    return (a, n) => (o(), i("div", {
      class: b(["lume-rate", { "lume-rate--disabled": e.disabled }]),
      role: "slider",
      "aria-valuenow": l.value
    }, [
      (o(!0), i(T, null, L(e.count, (u) => (o(), i("button", {
        key: u,
        type: "button",
        class: b(["lume-rate__item", { "is-on": u <= l.value }]),
        "aria-label": `${u}`,
        disabled: e.disabled,
        onClick: (d) => s(u)
      }, " ★ ", 10, dt))), 128))
    ], 10, ut));
  }
}), Is = /* @__PURE__ */ v(ct, [["__scopeId", "data-v-00052639"]]), rt = {
  class: "lume-tabs",
  role: "tablist"
}, mt = ["aria-selected", "onClick"], pt = /* @__PURE__ */ f({
  __name: "AppTabs",
  props: /* @__PURE__ */ A({
    tabs: { default: () => [] },
    glass: { type: Boolean }
  }, {
    modelValue: { default: "" },
    modelModifiers: {}
  }),
  emits: ["update:modelValue"],
  setup(e) {
    const t = e, l = w(e, "modelValue"), s = x(() => t.tabs.findIndex((_) => _.key === l.value)), a = M([]), n = M({ left: 0, width: 0 });
    function u(_, $) {
      _ instanceof HTMLElement && (a.value[$] = _);
    }
    function d() {
      const _ = a.value[s.value];
      n.value = _ ? { left: _.offsetLeft, width: _.offsetWidth } : { left: 0, width: 0 };
    }
    K(async () => {
      await X(), d(), window.addEventListener("resize", d);
    }), S(() => window.removeEventListener("resize", d)), U(
      [s, () => t.tabs],
      async () => {
        await X(), d();
      },
      { deep: !0 }
    );
    function m(_) {
      l.value = _, g("select");
    }
    return (_, $) => (o(), i("div", rt, [
      (o(!0), i(T, null, L(e.tabs, (y, k) => (o(), i("button", {
        key: y.key,
        ref_for: !0,
        ref: (D) => u(D, k),
        type: "button",
        role: "tab",
        "aria-selected": l.value === y.key,
        class: b(["lume-tabs__item", { "is-on": l.value === y.key }]),
        onClick: (D) => m(y.key)
      }, r(y.label), 11, mt))), 128)),
      c("span", {
        class: "lume-tabs__underline",
        style: V({ transform: `translateX(${n.value.left}px)`, width: `${n.value.width}px` })
      }, null, 4)
    ]));
  }
}), Ts = /* @__PURE__ */ v(pt, [["__scopeId", "data-v-c5a52846"]]), ft = {
  key: 0,
  class: "lume-card__head"
}, vt = { class: "lume-card__titles" }, _t = {
  key: 0,
  class: "lume-card__title"
}, ht = {
  key: 1,
  class: "lume-card__subtitle"
}, bt = { class: "lume-card__tools" }, yt = /* @__PURE__ */ f({
  __name: "AppCard",
  props: {
    title: {},
    subtitle: {},
    help: {},
    glass: { type: Boolean, default: void 0 },
    pad: { type: Boolean, default: !0 },
    clip: { type: Boolean, default: !0 }
  },
  setup(e) {
    const t = e, l = W();
    function s() {
      t.help && Ce({ title: t.title || "说明", message: t.help });
    }
    return (a, n) => {
      var u;
      return o(), i("section", {
        class: b(["lume-card", {
          "lume-card--glass": (u = t.glass) != null ? u : C(l).config.glass,
          "lume-card--pad": e.pad,
          "lume-card--clip": e.clip
        }])
      }, [
        e.title || e.subtitle || e.help || a.$slots.header || a.$slots.extra ? (o(), i("header", ft, [
          h(a.$slots, "header", {}, () => [
            c("div", vt, [
              e.title ? (o(), i("div", _t, r(e.title), 1)) : p("", !0),
              e.subtitle ? (o(), i("div", ht, r(e.subtitle), 1)) : p("", !0)
            ])
          ], !0),
          c("div", bt, [
            e.help ? (o(), i("button", {
              key: 0,
              class: "lume-card__help",
              type: "button",
              "aria-label": "说明",
              onClick: s
            }, "?")) : p("", !0),
            h(a.$slots, "extra", {}, void 0, !0)
          ])
        ])) : p("", !0),
        h(a.$slots, "default", {}, void 0, !0)
      ], 2);
    };
  }
}), Ls = /* @__PURE__ */ v(yt, [["__scopeId", "data-v-84e85116"]]), $t = { class: "lume-bar__inner lume-row" }, gt = { class: "lume-grow lume-bar__title" }, kt = /* @__PURE__ */ f({
  __name: "AppBar",
  props: {
    title: {},
    glass: { type: Boolean, default: void 0 },
    sticky: { type: Boolean, default: !0 }
  },
  setup(e) {
    const t = e, l = W();
    return (s, a) => {
      var n;
      return o(), i("header", {
        class: b(["lume-bar lume-safe-top", { "lume-bar--glass": (n = t.glass) != null ? n : C(l).config.glass, "lume-bar--sticky": e.sticky }])
      }, [
        c("div", $t, [
          h(s.$slots, "left", {}, void 0, !0),
          c("div", gt, [
            B(r(e.title), 1),
            h(s.$slots, "title", {}, void 0, !0)
          ]),
          h(s.$slots, "right", {}, void 0, !0)
        ])
      ], 2);
    };
  }
}), Vs = /* @__PURE__ */ v(kt, [["__scopeId", "data-v-965901ea"]]), wt = ["tabindex"], At = {
  key: 0,
  class: "lume-item__leading"
}, xt = { class: "lume-item__body lume-grow" }, Bt = { class: "lume-item__title" }, Ct = {
  key: 0,
  class: "lume-item__subtitle"
}, It = {
  key: 1,
  class: "lume-item__trailing"
}, Tt = /* @__PURE__ */ f({
  __name: "AppListItem",
  props: {
    title: {},
    subtitle: {},
    clickable: { type: Boolean, default: !1 },
    haptic: { default: "tap" }
  },
  emits: ["click"],
  setup(e, { emit: t }) {
    const l = e, s = t;
    function a(n) {
      var d;
      !l.clickable || (d = n.target) != null && d.closest(
        "button, a, input, select, textarea, [data-lume-no-ripple]"
      ) || (l.haptic !== "none" && g(l.haptic === "auto" ? "tap" : l.haptic), s("click", n));
    }
    return (n, u) => R((o(), i("div", {
      class: b(["lume-item", { "lume-item--clickable": e.clickable }]),
      role: "button",
      tabindex: e.clickable ? 0 : -1,
      onClick: a
    }, [
      n.$slots.leading ? (o(), i("div", At, [
        h(n.$slots, "leading", {}, void 0, !0)
      ])) : p("", !0),
      c("div", xt, [
        c("div", Bt, [
          h(n.$slots, "default", {}, () => [
            B(r(e.title), 1)
          ], !0)
        ]),
        e.subtitle || n.$slots.subtitle ? (o(), i("div", Ct, [
          h(n.$slots, "subtitle", {}, () => [
            B(r(e.subtitle), 1)
          ], !0)
        ])) : p("", !0)
      ]),
      n.$slots.trailing ? (o(), i("div", It, [
        h(n.$slots, "trailing", {}, void 0, !0)
      ])) : p("", !0)
    ], 10, wt)), [
      [C(ee)]
    ]);
  }
}), Es = /* @__PURE__ */ v(Tt, [["__scopeId", "data-v-f8cc44ee"]]), Lt = {
  key: 0,
  class: "lume-field__leading"
}, Vt = { class: "lume-field__main lume-grow" }, Et = { class: "lume-field__label" }, Mt = {
  key: 0,
  class: "lume-field__desc"
}, St = { class: "lume-field__value" }, Ot = {
  key: 1,
  class: "lume-field__arrow",
  "aria-hidden": "true"
}, Pt = /* @__PURE__ */ f({
  __name: "AppField",
  props: {
    label: {},
    description: {},
    clickable: { type: Boolean, default: !1 },
    arrow: { type: Boolean, default: !0 },
    haptic: { type: Boolean, default: !0 },
    stack: { type: Boolean, default: !1 },
    flush: { type: Boolean, default: !1 }
  },
  emits: ["click"],
  setup(e, { emit: t }) {
    const l = e, s = t;
    function a(n) {
      var d;
      !l.clickable || (d = n.target) != null && d.closest(
        "button, a, input, select, textarea, [data-lume-no-ripple]"
      ) || (l.haptic && g("tap"), s("click"));
    }
    return (n, u) => R((o(), i("div", {
      class: b(["lume-field", {
        "lume-field--clickable": e.clickable,
        "lume-field--stack": e.stack,
        "lume-field--flush": e.flush
      }]),
      onClick: a
    }, [
      n.$slots.leading ? (o(), i("div", Lt, [
        h(n.$slots, "leading", {}, void 0, !0)
      ])) : p("", !0),
      c("div", Vt, [
        c("div", Et, [
          h(n.$slots, "label", {}, () => [
            B(r(e.label), 1)
          ], !0)
        ]),
        e.description || n.$slots.description ? (o(), i("div", Mt, [
          h(n.$slots, "description", {}, () => [
            B(r(e.description), 1)
          ], !0)
        ])) : p("", !0)
      ]),
      c("div", St, [
        h(n.$slots, "default", {}, void 0, !0)
      ]),
      e.clickable && e.arrow ? (o(), i("span", Ot, "›")) : p("", !0)
    ], 2)), [
      [C(ee)]
    ]);
  }
}), Ms = /* @__PURE__ */ v(Pt, [["__scopeId", "data-v-1e259c69"]]), Dt = { class: "lume-group" }, Rt = {
  key: 0,
  class: "lume-group__title"
}, zt = /* @__PURE__ */ f({
  __name: "AppCellGroup",
  props: {
    title: {},
    glass: { type: Boolean, default: void 0 }
  },
  setup(e) {
    const t = e, l = W();
    return (s, a) => {
      var n;
      return o(), i("section", Dt, [
        e.title ? (o(), i("div", Rt, r(e.title), 1)) : p("", !0),
        c("div", {
          class: b(["lume-group__body", { "lume-group__body--glass": (n = t.glass) != null ? n : C(l).config.glass }])
        }, [
          h(s.$slots, "default", {}, void 0, !0)
        ], 2)
      ]);
    };
  }
}), Ss = /* @__PURE__ */ v(zt, [["__scopeId", "data-v-90e439e3"]]), ce = Symbol("lume-collapse"), Wt = { class: "lume-collapse" }, Ut = /* @__PURE__ */ f({
  __name: "AppCollapse",
  props: /* @__PURE__ */ A({
    accordion: { type: Boolean, default: !1 }
  }, {
    modelValue: { default: () => [] },
    modelModifiers: {}
  }),
  emits: ["update:modelValue"],
  setup(e) {
    const t = e, l = w(e, "modelValue");
    function s(n) {
      return l.value.includes(n);
    }
    function a(n) {
      s(n) ? l.value = l.value.filter((u) => u !== n) : l.value = t.accordion ? [n] : [...l.value, n];
    }
    return pe(ce, { toggle: a, isOpen: s }), (n, u) => (o(), i("div", Wt, [
      h(n.$slots, "default", {}, void 0, !0)
    ]));
  }
}), Os = /* @__PURE__ */ v(Ut, [["__scopeId", "data-v-e37d3f2e"]]), Nt = ["aria-expanded"], Ft = { class: "lume-collapse-item__title" }, Ht = { class: "lume-collapse-item__body" }, qt = { class: "lume-collapse-item__inner" }, Yt = /* @__PURE__ */ f({
  __name: "AppCollapseItem",
  props: {
    name: {},
    title: {}
  },
  setup(e) {
    const t = e, l = se(ce, null), s = x(() => l ? l.isOpen(t.name) : !1);
    function a() {
      l == null || l.toggle(t.name), g("select");
    }
    return (n, u) => (o(), i("div", {
      class: b(["lume-collapse-item", { "is-open": s.value }])
    }, [
      c("button", {
        type: "button",
        class: "lume-collapse-item__head",
        "aria-expanded": s.value,
        onClick: a
      }, [
        c("span", Ft, [
          h(n.$slots, "title", {}, () => [
            B(r(e.title), 1)
          ], !0)
        ]),
        u[0] || (u[0] = c("span", {
          class: "lume-collapse-item__arrow",
          "aria-hidden": "true"
        }, "›", -1))
      ], 8, Nt),
      c("div", Ht, [
        c("div", qt, [
          h(n.$slots, "default", {}, void 0, !0)
        ])
      ])
    ], 2));
  }
}), Ps = /* @__PURE__ */ v(Yt, [["__scopeId", "data-v-e89f9909"]]), jt = {
  key: 0,
  class: "lume-panel__title"
}, Xt = /* @__PURE__ */ f({
  __name: "AppSheet",
  props: {
    show: { type: Boolean },
    title: {},
    position: { default: "auto" },
    closeOnOverlay: { type: Boolean, default: !0 },
    glass: { type: Boolean, default: void 0 },
    maxWidth: { default: "520px" }
  },
  emits: ["update:show"],
  setup(e, { emit: t }) {
    const l = e, s = t, a = W();
    U(
      () => l.show,
      (u) => u ? Y() : I(),
      { immediate: !0 }
    ), S(() => {
      l.show && I();
    });
    function n() {
      s("update:show", !1);
    }
    return (u, d) => (o(), N(F, { to: "body" }, [
      O(z, { name: "lume-sheet" }, {
        default: P(() => {
          var m;
          return [
            e.show ? (o(), i("div", {
              key: 0,
              class: "lume-overlay",
              onClick: d[0] || (d[0] = q((_) => e.closeOnOverlay && n(), ["self"]))
            }, [
              c("div", {
                class: b(["lume-panel", [`lume-panel--${e.position}`, { "lume-panel--glass": (m = e.glass) != null ? m : C(a).config.glass }]]),
                style: V({ maxWidth: e.maxWidth }),
                role: "dialog",
                "aria-modal": "true"
              }, [
                e.title ? (o(), i("div", jt, r(e.title), 1)) : p("", !0),
                h(u.$slots, "default", {}, void 0, !0)
              ], 6)
            ])) : p("", !0)
          ];
        }),
        _: 3
      })
    ]));
  }
}), Ds = /* @__PURE__ */ v(Xt, [["__scopeId", "data-v-6517a469"]]), Gt = {
  key: 0,
  class: "lume-panel__title"
}, Kt = {
  key: 1,
  class: "lume-panel__msg"
}, Jt = {
  key: 2,
  class: "lume-panel__footer lume-row"
}, Qt = /* @__PURE__ */ f({
  __name: "AppDialog",
  props: {
    show: { type: Boolean },
    title: {},
    message: {},
    closeOnOverlay: { type: Boolean, default: !0 },
    glass: { type: Boolean, default: void 0 },
    width: { default: "340px" }
  },
  emits: ["update:show"],
  setup(e, { emit: t }) {
    const l = e, s = t, a = W();
    U(
      () => l.show,
      (u) => u ? Y() : I(),
      { immediate: !0 }
    ), S(() => {
      l.show && I();
    });
    function n() {
      s("update:show", !1);
    }
    return (u, d) => (o(), N(F, { to: "body" }, [
      O(z, { name: "lume-dialog" }, {
        default: P(() => {
          var m;
          return [
            e.show ? (o(), i("div", {
              key: 0,
              class: "lume-overlay",
              onClick: d[0] || (d[0] = q((_) => e.closeOnOverlay && n(), ["self"]))
            }, [
              c("div", {
                class: b(["lume-panel", { "lume-panel--glass": (m = e.glass) != null ? m : C(a).config.glass }]),
                style: V({ maxWidth: e.width }),
                role: "alertdialog",
                "aria-modal": "true"
              }, [
                e.title ? (o(), i("div", Gt, r(e.title), 1)) : p("", !0),
                e.message ? (o(), i("div", Kt, r(e.message), 1)) : p("", !0),
                h(u.$slots, "default", {}, void 0, !0),
                u.$slots.footer ? (o(), i("div", Jt, [
                  h(u.$slots, "footer", {}, void 0, !0)
                ])) : p("", !0)
              ], 6)
            ])) : p("", !0)
          ];
        }),
        _: 3
      })
    ]));
  }
}), Rs = /* @__PURE__ */ v(Qt, [["__scopeId", "data-v-87aec707"]]), Zt = /* @__PURE__ */ f({
  __name: "AppDrawer",
  props: {
    show: { type: Boolean },
    position: { default: "auto" },
    size: { default: "80%" },
    closeOnOverlay: { type: Boolean, default: !0 },
    glass: { type: Boolean }
  },
  emits: ["update:show"],
  setup(e, { emit: t }) {
    const l = e, s = t, a = W();
    U(
      () => l.show,
      (u) => u ? Y() : I(),
      { immediate: !0 }
    ), S(() => {
      l.show && I();
    });
    function n() {
      s("update:show", !1);
    }
    return (u, d) => (o(), N(F, { to: "body" }, [
      O(z, { name: "lume-drawer" }, {
        default: P(() => {
          var m;
          return [
            e.show ? (o(), i("div", {
              key: 0,
              class: "lume-overlay",
              onClick: d[0] || (d[0] = q((_) => e.closeOnOverlay && n(), ["self"]))
            }, [
              c("div", {
                class: b(["lume-drawer", [`lume-drawer--${e.position}`, { "lume-drawer--glass": (m = e.glass) != null ? m : C(a).config.glass }]]),
                style: V(e.position === "bottom" || e.position === "auto" ? { maxHeight: e.size } : { maxWidth: e.size }),
                role: "dialog",
                "aria-modal": "true"
              }, [
                h(u.$slots, "default", {}, void 0, !0)
              ], 6)
            ])) : p("", !0)
          ];
        }),
        _: 3
      })
    ]));
  }
}), zs = /* @__PURE__ */ v(Zt, [["__scopeId", "data-v-88a2fc63"]]), el = {
  key: 0,
  class: "lume-panel__title"
}, tl = ["disabled", "onClick"], ll = /* @__PURE__ */ f({
  __name: "AppActionSheet",
  props: {
    show: { type: Boolean },
    title: {},
    actions: { default: () => [] },
    cancelText: { default: "取消" },
    closeOnOverlay: { type: Boolean, default: !0 },
    glass: { type: Boolean, default: void 0 }
  },
  emits: ["update:show", "select"],
  setup(e, { emit: t }) {
    const l = e, s = t, a = W();
    U(
      () => l.show,
      (d) => d ? Y() : I(),
      { immediate: !0 }
    ), S(() => {
      l.show && I();
    });
    function n() {
      s("update:show", !1);
    }
    function u(d, m) {
      d.disabled || (g(d.danger ? "warning" : "tap"), s("select", d, m), n());
    }
    return (d, m) => (o(), N(F, { to: "body" }, [
      O(z, { name: "lume-as" }, {
        default: P(() => {
          var _;
          return [
            e.show ? (o(), i("div", {
              key: 0,
              class: "lume-overlay",
              onClick: m[0] || (m[0] = q(($) => e.closeOnOverlay && n(), ["self"]))
            }, [
              c("div", {
                class: b(["lume-panel", { "lume-panel--glass": (_ = e.glass) != null ? _ : C(a).config.glass }]),
                role: "dialog"
              }, [
                e.title ? (o(), i("div", el, r(e.title), 1)) : p("", !0),
                (o(!0), i(T, null, L(e.actions, ($, y) => (o(), i("button", {
                  key: y,
                  type: "button",
                  class: b(["lume-action", { "lume-action--danger": $.danger }]),
                  disabled: $.disabled,
                  onClick: (k) => u($, y)
                }, r($.label), 11, tl))), 128)),
                m[1] || (m[1] = c("div", { class: "lume-action__gap" }, null, -1)),
                c("button", {
                  type: "button",
                  class: "lume-action lume-action--cancel",
                  onClick: n
                }, r(e.cancelText), 1)
              ], 2)
            ])) : p("", !0)
          ];
        }),
        _: 1
      })
    ]));
  }
}), Ws = /* @__PURE__ */ v(ll, [["__scopeId", "data-v-05bb0125"]]), sl = /* @__PURE__ */ f({
  __name: "AppPopover",
  props: {
    placement: { default: "bottom" }
  },
  setup(e) {
    const t = M(!1), l = M(null);
    function s() {
      t.value = !t.value;
    }
    function a(n) {
      l.value && !l.value.contains(n.target) && (t.value = !1);
    }
    return K(() => document.addEventListener("click", a, !0)), S(() => document.removeEventListener("click", a, !0)), (n, u) => (o(), i("span", {
      ref_key: "root",
      ref: l,
      class: "lume-popover"
    }, [
      c("span", {
        class: "lume-popover__trigger",
        onClick: s
      }, [
        h(n.$slots, "trigger", {}, void 0, !0)
      ]),
      O(z, { name: "lume-pop" }, {
        default: P(() => [
          t.value ? (o(), i("div", {
            key: 0,
            class: b(["lume-popover__panel", `lume-popover__panel--${e.placement}`]),
            role: "dialog"
          }, [
            h(n.$slots, "default", {}, void 0, !0)
          ], 2)) : p("", !0)
        ]),
        _: 3
      })
    ], 512));
  }
}), Us = /* @__PURE__ */ v(sl, [["__scopeId", "data-v-75956795"]]), al = /* @__PURE__ */ f({
  __name: "AppTooltip",
  props: {
    text: {},
    placement: { default: "top" }
  },
  setup(e) {
    const t = M(!1);
    return (l, s) => (o(), i("span", {
      class: "lume-tip",
      onMouseenter: s[0] || (s[0] = (a) => t.value = !0),
      onMouseleave: s[1] || (s[1] = (a) => t.value = !1),
      onFocusin: s[2] || (s[2] = (a) => t.value = !0),
      onFocusout: s[3] || (s[3] = (a) => t.value = !1),
      onClick: s[4] || (s[4] = (a) => t.value = !t.value)
    }, [
      h(l.$slots, "default", {}, void 0, !0),
      O(z, { name: "lume-tip" }, {
        default: P(() => [
          t.value && (e.text || l.$slots.content) ? (o(), i("span", {
            key: 0,
            class: b(["lume-tip__bubble", `lume-tip__bubble--${e.placement}`]),
            role: "tooltip"
          }, [
            h(l.$slots, "content", {}, () => [
              B(r(e.text), 1)
            ], !0)
          ], 2)) : p("", !0)
        ]),
        _: 3
      })
    ], 32));
  }
}), Ns = /* @__PURE__ */ v(al, [["__scopeId", "data-v-44cb8c45"]]), nl = { class: "lume-spinner-wrap" }, ol = {
  key: 0,
  class: "lume-spinner__label"
}, il = /* @__PURE__ */ f({
  __name: "AppSpinner",
  props: {
    size: { default: 20 },
    label: {}
  },
  setup(e) {
    return (t, l) => (o(), i("span", nl, [
      c("span", {
        class: "lume-spinner",
        style: V({ width: `${e.size}px`, height: `${e.size}px` })
      }, null, 4),
      e.label ? (o(), i("span", ol, r(e.label), 1)) : p("", !0)
    ]));
  }
}), Fs = /* @__PURE__ */ v(il, [["__scopeId", "data-v-84067ad3"]]), ul = /* @__PURE__ */ f({
  __name: "AppSkeleton",
  props: {
    width: { default: "100%" },
    height: { default: "1em" },
    radius: { default: "6px" }
  },
  setup(e) {
    return (t, l) => (o(), i("span", {
      class: "lume-skeleton",
      style: V({ width: e.width, height: e.height, borderRadius: e.radius })
    }, null, 4));
  }
}), Hs = /* @__PURE__ */ v(ul, [["__scopeId", "data-v-4507623e"]]), dl = /* @__PURE__ */ f({
  __name: "AppProgress",
  props: {
    value: { default: 0 },
    max: { default: 100 },
    indeterminate: { type: Boolean, default: !1 },
    glass: { type: Boolean }
  },
  setup(e) {
    return (t, l) => (o(), i("div", {
      class: b(["lume-progress", { "lume-progress--indet": e.indeterminate }]),
      role: "progressbar"
    }, [
      c("div", {
        class: "lume-progress__bar",
        style: V(e.indeterminate ? {} : { width: `${Math.min(100, e.value / e.max * 100)}%` })
      }, null, 4)
    ], 2));
  }
}), qs = /* @__PURE__ */ v(dl, [["__scopeId", "data-v-d7f8dbdd"]]), cl = { class: "lume-step__dot" }, rl = { class: "lume-step__body" }, ml = { class: "lume-step__title" }, pl = {
  key: 0,
  class: "lume-step__desc"
}, fl = /* @__PURE__ */ f({
  __name: "AppSteps",
  props: {
    steps: { default: () => [] },
    active: { default: 0 },
    direction: { default: "horizontal" }
  },
  setup(e) {
    return (t, l) => (o(), i("ol", {
      class: b(["lume-steps", `lume-steps--${e.direction}`])
    }, [
      (o(!0), i(T, null, L(e.steps, (s, a) => (o(), i("li", {
        key: a,
        class: b(["lume-step", { "is-done": a < e.active, "is-active": a === e.active }])
      }, [
        c("span", cl, r(a < e.active ? "✓" : a + 1), 1),
        c("span", rl, [
          c("span", ml, r(s.title), 1),
          s.description ? (o(), i("span", pl, r(s.description), 1)) : p("", !0)
        ])
      ], 2))), 128))
    ], 2));
  }
}), Ys = /* @__PURE__ */ v(fl, [["__scopeId", "data-v-ea663874"]]), vl = { class: "lume-timeline" }, _l = { class: "lume-tl-item__body" }, hl = { class: "lume-tl-item__head" }, bl = { class: "lume-tl-item__title" }, yl = {
  key: 0,
  class: "lume-tl-item__time"
}, $l = {
  key: 0,
  class: "lume-tl-item__content"
}, gl = /* @__PURE__ */ f({
  __name: "AppTimeline",
  props: {
    items: { default: () => [] }
  },
  setup(e) {
    return (t, l) => (o(), i("ul", vl, [
      (o(!0), i(T, null, L(e.items, (s, a) => (o(), i("li", {
        key: a,
        class: b(["lume-tl-item", `lume-tl-item--${s.type || "info"}`])
      }, [
        l[0] || (l[0] = c("span", {
          class: "lume-tl-item__dot",
          "aria-hidden": "true"
        }, null, -1)),
        c("div", _l, [
          c("div", hl, [
            c("span", bl, r(s.title), 1),
            s.time ? (o(), i("span", yl, r(s.time), 1)) : p("", !0)
          ]),
          s.content ? (o(), i("div", $l, r(s.content), 1)) : p("", !0)
        ])
      ], 2))), 128))
    ]));
  }
}), js = /* @__PURE__ */ v(gl, [["__scopeId", "data-v-977d70d2"]]), kl = ["src"], wl = { key: 1 }, Al = /* @__PURE__ */ f({
  __name: "AppAvatar",
  props: {
    src: {},
    name: {},
    size: { default: 40 },
    round: { type: Boolean, default: !0 }
  },
  setup(e) {
    const t = e, l = x(() => (t.name || "").trim().slice(0, 2).toUpperCase());
    return (s, a) => (o(), i("span", {
      class: b(["lume-avatar", { "lume-avatar--round": e.round }]),
      style: V({ width: `${e.size}px`, height: `${e.size}px`, fontSize: `${Math.round(e.size * 0.4)}px` })
    }, [
      e.src ? (o(), i("img", {
        key: 0,
        src: e.src,
        alt: ""
      }, null, 8, kl)) : (o(), i("span", wl, r(l.value), 1))
    ], 6));
  }
}), Xs = /* @__PURE__ */ v(Al, [["__scopeId", "data-v-fa4fded0"]]), xl = { class: "lume-badge-wrap" }, Bl = {
  key: 0,
  class: "lume-badge lume-badge--dot"
}, Cl = {
  key: 1,
  class: "lume-badge"
}, Il = /* @__PURE__ */ f({
  __name: "AppBadge",
  props: {
    count: {},
    dot: { type: Boolean },
    max: { default: 99 }
  },
  setup(e) {
    return (t, l) => (o(), i("span", xl, [
      h(t.$slots, "default", {}, void 0, !0),
      e.dot ? (o(), i("span", Bl)) : e.count !== void 0 && e.count !== "" ? (o(), i("span", Cl, r(typeof e.count == "number" && e.count > e.max ? `${e.max}+` : e.count), 1)) : p("", !0)
    ]));
  }
}), Gs = /* @__PURE__ */ v(Il, [["__scopeId", "data-v-ba46c6c6"]]), Tl = /* @__PURE__ */ f({
  __name: "AppTag",
  props: {
    variant: { default: "default" }
  },
  setup(e) {
    return (t, l) => (o(), i("span", {
      class: b(["lume-tag", `lume-tag--${e.variant}`])
    }, [
      h(t.$slots, "default", {}, void 0, !0)
    ], 2));
  }
}), Ks = /* @__PURE__ */ v(Tl, [["__scopeId", "data-v-e45e0089"]]), Ll = { class: "lume-empty" }, Vl = {
  class: "lume-empty__icon",
  "aria-hidden": "true"
}, El = { class: "lume-empty__title" }, Ml = {
  key: 0,
  class: "lume-empty__desc"
}, Sl = {
  key: 1,
  class: "lume-empty__action"
}, Ol = /* @__PURE__ */ f({
  __name: "AppEmpty",
  props: {
    title: { default: "暂无数据" },
    description: {}
  },
  setup(e) {
    return (t, l) => (o(), i("div", Ll, [
      c("div", Vl, [
        h(t.$slots, "icon", {}, () => [
          l[0] || (l[0] = B("◍", -1))
        ], !0)
      ]),
      c("div", El, r(e.title), 1),
      e.description ? (o(), i("div", Ml, r(e.description), 1)) : p("", !0),
      t.$slots.default ? (o(), i("div", Sl, [
        h(t.$slots, "default", {}, void 0, !0)
      ])) : p("", !0)
    ]));
  }
}), Js = /* @__PURE__ */ v(Ol, [["__scopeId", "data-v-e17cb3c5"]]), Pl = { class: "lume-result" }, Dl = {
  key: 0,
  class: "lume-result__title"
}, Rl = {
  key: 1,
  class: "lume-result__desc"
}, zl = {
  key: 2,
  class: "lume-result__extra"
}, Wl = /* @__PURE__ */ f({
  __name: "AppResult",
  props: {
    status: { default: "info" },
    title: {},
    description: {}
  },
  setup(e) {
    const t = e, l = { info: "ℹ", success: "✓", warning: "!", danger: "✕" };
    return (s, a) => (o(), i("div", Pl, [
      c("div", {
        class: b(["lume-result__icon", `lume-result__icon--${t.status}`])
      }, r(l[t.status]), 3),
      e.title ? (o(), i("div", Dl, r(e.title), 1)) : p("", !0),
      e.description ? (o(), i("div", Rl, r(e.description), 1)) : p("", !0),
      s.$slots.default ? (o(), i("div", zl, [
        h(s.$slots, "default", {}, void 0, !0)
      ])) : p("", !0)
    ]));
  }
}), Qs = /* @__PURE__ */ v(Wl, [["__scopeId", "data-v-4c6d8570"]]), Ul = {
  key: 0,
  class: "lume-divider__text"
}, Nl = /* @__PURE__ */ f({
  __name: "AppDivider",
  props: {
    text: {},
    dashed: { type: Boolean, default: !1 }
  },
  setup(e) {
    const t = e, l = fe(), s = x(() => !!t.text || !!l.default);
    return (a, n) => (o(), i("div", {
      class: b(["lume-divider", { "lume-divider--plain": !s.value, "lume-divider--dashed": e.dashed }]),
      role: "separator"
    }, [
      s.value ? (o(), i("span", Ul, [
        h(a.$slots, "default", {}, () => [
          B(r(e.text), 1)
        ], !0)
      ])) : p("", !0)
    ], 2));
  }
}), Zs = /* @__PURE__ */ v(Nl, [["__scopeId", "data-v-eff3fb50"]]), Fl = {
  class: "lume-notice__icon",
  "aria-hidden": "true"
}, Hl = { class: "lume-notice__text" }, ql = /* @__PURE__ */ f({
  __name: "AppNoticeBar",
  props: {
    type: { default: "info" },
    text: {},
    closable: { type: Boolean, default: !1 }
  },
  setup(e) {
    const t = e, l = { info: "ℹ", success: "✓", warning: "!", danger: "✕" }, s = M(!0);
    return (a, n) => s.value ? (o(), i("div", {
      key: 0,
      class: b(["lume-notice", `lume-notice--${t.type}`]),
      role: "alert"
    }, [
      c("span", Fl, r(l[t.type]), 1),
      c("span", Hl, [
        h(a.$slots, "default", {}, () => [
          B(r(e.text), 1)
        ], !0)
      ]),
      e.closable ? (o(), i("button", {
        key: 0,
        class: "lume-notice__close",
        "aria-label": "关闭",
        onClick: n[0] || (n[0] = (u) => s.value = !1)
      }, "×")) : p("", !0)
    ], 2)) : p("", !0);
  }
}), ea = /* @__PURE__ */ v(ql, [["__scopeId", "data-v-bdeb60fb"]]), Yl = { class: "lume-search" }, jl = ["placeholder", "disabled"], Xl = /* @__PURE__ */ f({
  __name: "AppSearchBar",
  props: /* @__PURE__ */ A({
    placeholder: { default: "搜索" },
    disabled: { type: Boolean, default: !1 }
  }, {
    modelValue: { default: "" },
    modelModifiers: {}
  }),
  emits: ["update:modelValue"],
  setup(e) {
    const t = w(e, "modelValue");
    return (l, s) => (o(), i("label", Yl, [
      s[2] || (s[2] = c("span", {
        class: "lume-search__icon",
        "aria-hidden": "true"
      }, "⌕", -1)),
      R(c("input", {
        "onUpdate:modelValue": s[0] || (s[0] = (a) => t.value = a),
        class: "lume-search__input",
        type: "search",
        placeholder: e.placeholder,
        disabled: e.disabled
      }, null, 8, jl), [
        [Q, t.value]
      ]),
      t.value ? (o(), i("button", {
        key: 0,
        class: "lume-search__clear",
        "aria-label": "清除",
        onClick: s[1] || (s[1] = q((a) => t.value = "", ["prevent"]))
      }, "×")) : p("", !0)
    ]));
  }
}), ta = /* @__PURE__ */ v(Xl, [["__scopeId", "data-v-63e91e4d"]]), Gl = { class: "lume-pagination" }, Kl = ["disabled"], Jl = ["disabled", "onClick"], Ql = ["disabled"], Zl = /* @__PURE__ */ f({
  __name: "AppPagination",
  props: /* @__PURE__ */ A({
    total: { default: 0 },
    pageSize: { default: 10 },
    disabled: { type: Boolean, default: !1 }
  }, {
    modelValue: { default: 1 },
    modelModifiers: {}
  }),
  emits: ["update:modelValue"],
  setup(e) {
    const t = e, l = w(e, "modelValue"), s = x(() => Math.max(1, Math.ceil(t.total / t.pageSize)));
    function a(n) {
      if (t.disabled) return;
      const u = Math.min(s.value, Math.max(1, n));
      u !== l.value && (l.value = u, g("select"));
    }
    return (n, u) => (o(), i("div", Gl, [
      c("button", {
        class: "lume-pagination__btn",
        disabled: e.disabled || l.value <= 1,
        "aria-label": "上一页",
        onClick: u[0] || (u[0] = (d) => a(l.value - 1))
      }, " ‹ ", 8, Kl),
      (o(!0), i(T, null, L(s.value, (d) => (o(), i("button", {
        key: d,
        class: b(["lume-pagination__btn", { "is-on": d === l.value }]),
        disabled: e.disabled,
        onClick: (m) => a(d)
      }, r(d), 11, Jl))), 128)),
      c("button", {
        class: "lume-pagination__btn",
        disabled: e.disabled || l.value >= s.value,
        "aria-label": "下一页",
        onClick: u[1] || (u[1] = (d) => a(l.value + 1))
      }, " › ", 8, Ql)
    ]));
  }
}), la = /* @__PURE__ */ v(Zl, [["__scopeId", "data-v-8abe76f0"]]), es = /* @__PURE__ */ f({
  __name: "AppBackTop",
  props: {
    threshold: { default: 300 },
    target: {}
  },
  setup(e) {
    const t = e, l = M(!1);
    function s() {
      return t.target ? document.querySelector(t.target) : window;
    }
    function a() {
      const u = s(), d = u === window ? window.scrollY || document.documentElement.scrollTop : u.scrollTop;
      l.value = d > t.threshold;
    }
    function n() {
      const u = s();
      u === window ? window.scrollTo({ top: 0, behavior: "smooth" }) : u.scrollTo({ top: 0, behavior: "smooth" }), g("tap");
    }
    return K(() => {
      const u = s();
      u === window ? window.addEventListener("scroll", a, { passive: !0 }) : u.addEventListener("scroll", a, { passive: !0 }), a();
    }), S(() => {
      const u = s();
      u === window ? window.removeEventListener("scroll", a) : u.removeEventListener("scroll", a);
    }), (u, d) => (o(), N(F, { to: "body" }, [
      O(z, { name: "lume-fab" }, {
        default: P(() => [
          l.value ? (o(), i("button", {
            key: 0,
            class: "lume-backtop",
            "aria-label": "回到顶部",
            onClick: n
          }, "↑")) : p("", !0)
        ]),
        _: 1
      })
    ]));
  }
}), sa = /* @__PURE__ */ v(es, [["__scopeId", "data-v-b2f42d47"]]), ts = {
  class: "lume-toasts",
  "aria-live": "polite"
}, ls = /* @__PURE__ */ f({
  __name: "AppToastHost",
  setup(e) {
    return (t, l) => (o(), N(F, { to: "body" }, [
      c("div", ts, [
        O(ve, { name: "lume-toast" }, {
          default: P(() => [
            (o(!0), i(T, null, L(C(G), (s) => (o(), i("div", {
              key: s.id,
              class: b(["lume-toast", `lume-toast--${s.type}`])
            }, r(s.text), 3))), 128))
          ]),
          _: 1
        })
      ])
    ]));
  }
}), aa = /* @__PURE__ */ v(ls, [["__scopeId", "data-v-01c68984"]]), ss = {
  class: "lume-panel",
  role: "alertdialog",
  "aria-modal": "true"
}, as = { class: "lume-panel__title" }, ns = { class: "lume-panel__msg" }, os = {
  key: 0,
  class: "lume-panel__step"
}, is = { class: "lume-panel__footer" }, us = /* @__PURE__ */ f({
  __name: "AppDialogHost",
  setup(e) {
    const t = x(() => E[0]);
    U(
      () => E.length,
      (d) => d > 0 ? Y() : I()
    ), S(() => I());
    const l = x(
      () => {
        var d;
        return ((d = t.value) == null ? void 0 : d.kind) === "confirm" ? t.value.steps[t.value.index] : void 0;
      }
    ), s = x(() => {
      var d;
      return ((d = t.value) == null ? void 0 : d.kind) === "confirm" ? t.value.steps.length : 1;
    }), a = x(() => {
      var d;
      return ((d = t.value) == null ? void 0 : d.kind) === "confirm" ? t.value.index + 1 : 0;
    });
    function n() {
      const d = t.value;
      if (d) {
        if (g("confirm"), d.kind === "alert") {
          d.resolve(), E.shift();
          return;
        }
        if (d.index < d.steps.length - 1) {
          d.index++;
          return;
        }
        d.resolve(!0), E.shift();
      }
    }
    function u() {
      const d = t.value;
      !d || d.kind !== "confirm" || (g("tap"), d.resolve(!1), E.shift());
    }
    return (d, m) => (o(), N(F, { to: "body" }, [
      O(z, { name: "lume-dialog" }, {
        default: P(() => {
          var _, $, y, k, D;
          return [
            t.value ? (o(), i("div", {
              key: 0,
              class: "lume-overlay",
              onClick: m[0] || (m[0] = q((ds) => t.value.kind === "confirm" && u(), ["self"]))
            }, [
              c("div", ss, [
                c("div", as, r(t.value.kind === "confirm" ? (_ = l.value) == null ? void 0 : _.title : t.value.title), 1),
                c("div", ns, r(t.value.kind === "confirm" ? ($ = l.value) == null ? void 0 : $.message : t.value.message), 1),
                t.value.kind === "confirm" && s.value > 1 ? (o(), i("div", os, " 第 " + r(a.value) + " / " + r(s.value) + " 次确认 ", 1)) : p("", !0),
                c("div", is, [
                  t.value.kind === "confirm" ? (o(), i("button", {
                    key: 0,
                    class: "lume-dlg__btn",
                    type: "button",
                    onClick: u
                  }, r(((y = l.value) == null ? void 0 : y.cancelText) || "取消"), 1)) : p("", !0),
                  c("button", {
                    class: b(["lume-dlg__btn", (k = l.value) != null && k.danger ? "lume-dlg__btn--danger" : "lume-dlg__btn--primary"]),
                    type: "button",
                    onClick: n
                  }, r(t.value.kind === "confirm" ? ((D = l.value) == null ? void 0 : D.okText) || (a.value < s.value ? "继续" : "确认") : t.value.okText || "知道了"), 3)
                ])
              ])
            ])) : p("", !0)
          ];
        }),
        _: 1
      })
    ]));
  }
}), na = /* @__PURE__ */ v(us, [["__scopeId", "data-v-95fb4386"]]);
export {
  Ws as AppActionSheet,
  Xs as AppAvatar,
  sa as AppBackTop,
  Gs as AppBadge,
  Vs as AppBar,
  bs as AppButton,
  Ls as AppCard,
  Ss as AppCellGroup,
  ks as AppCheckbox,
  Os as AppCollapse,
  Ps as AppCollapseItem,
  Rs as AppDialog,
  na as AppDialogHost,
  Zs as AppDivider,
  zs as AppDrawer,
  Js as AppEmpty,
  Ms as AppField,
  ys as AppInput,
  Es as AppListItem,
  ea as AppNoticeBar,
  la as AppPagination,
  Us as AppPopover,
  qs as AppProgress,
  ws as AppRadioGroup,
  Is as AppRate,
  Qs as AppResult,
  ta as AppSearchBar,
  As as AppSegmented,
  xs as AppSelect,
  Ds as AppSheet,
  Hs as AppSkeleton,
  Bs as AppSlider,
  Fs as AppSpinner,
  Cs as AppStepper,
  Ys as AppSteps,
  gs as AppSwitch,
  Ts as AppTabs,
  Ks as AppTag,
  $s as AppTextarea,
  js as AppTimeline,
  aa as AppToastHost,
  Ns as AppTooltip,
  ie as LUME_KEY,
  Ce as alert,
  ye as canVibrate,
  vs as confirm,
  _s as confirm2,
  hs as confirmSteps,
  rs as createLume,
  E as dialogs,
  Be as dismiss,
  g as haptic,
  be as isAndroid,
  ms as isScrollLocked,
  Y as lockScroll,
  we as readableOn,
  he as setHapticsEnabled,
  fs as toast,
  G as toasts,
  I as unlockScroll,
  W as useLume,
  ee as vRipple,
  ps as vTap
};
