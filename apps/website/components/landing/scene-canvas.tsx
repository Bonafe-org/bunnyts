"use client"

// The fixed full-screen backdrop: one image per chapter, morphed into the next through blur and displacement, and pushed around like a liquid by the pointer.

import NextImage from "next/image"
import { useEffect, useRef, useState } from "react"
import { motion, prefersReducedMotion } from "@/lib/landing-motion"
import { LANDING_SCENES, SCENE_SIZES, pickFromSrcSet, sceneImage } from "@/lib/landing-scenes"

const VERTEX = `#version 300 es
in vec2 position;
out vec2 vUv;
void main() {
  vUv = position * 0.5 + 0.5;
  gl_Position = vec4(position, 0.0, 1.0);
}`

/**
 * The pointer's wake: a small velocity field the pointer stirs and that settles on its own.
 * Velocities are stored as colours, with mid-grey meaning "still".
 */
const FLOW_FRAGMENT = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uPrevious;
uniform vec2 uTexel;
uniform vec2 uPointer;
uniform vec2 uVelocity;
uniform float uAspect;
uniform float uStir;

vec2 read(vec2 uv) {
  return texture(uPrevious, uv).rg * 2.0 - 1.0;
}

void main() {
  // Spread into the neighbours a little, so the wake widens as it fades.
  vec2 around = (read(vUv + vec2(uTexel.x, 0.0)) + read(vUv - vec2(uTexel.x, 0.0))
    + read(vUv + vec2(0.0, uTexel.y)) + read(vUv - vec2(0.0, uTexel.y))) * 0.25;
  vec2 velocity = mix(read(vUv), around, 0.35) * 0.965;
  if (length(velocity) < 0.02) velocity = vec2(0.0);

  vec2 offset = vUv - uPointer;
  offset.x *= uAspect;
  float reach = exp(-dot(offset, offset) / 0.012) * uStir;
  velocity = mix(velocity, clamp(uVelocity, -1.0, 1.0), reach);

  outColor = vec4(velocity * 0.5 + 0.5, 0.0, 1.0);
}`

const FLOW_SIZE = 128
/** The most pixels the backdrop is drawn at, whatever the size and density of the screen. */
const MAX_CANVAS_PIXELS = 1_600_000
/** How long after the last pointer move or image change the wake needs every frame, in ms. */
const WAKE_SETTLE_MS = 2500
/** How far the image is pushed, in screen widths, where the wake is strongest. */
const FLOW_DISTORTION = 0.07
/** Pointer travel (as a fraction of the screen per frame) that counts as full speed. */
const FLOW_FULL_SPEED = 0.03

const FRAGMENT = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uFrom;
uniform sampler2D uTo;
uniform sampler2D uFlow;
uniform float uFlowStrength;
uniform vec2 uResolution;
uniform vec2 uFromSize;
uniform vec2 uToSize;
uniform vec2 uFromFocus;
uniform vec2 uToFocus;
uniform float uMix;
uniform float uBlur;
uniform float uDim;
uniform float uTime;

const float PI = 3.14159265;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

// object-fit: cover, in UV space. Whichever sides are cropped, the crop follows the subject.
vec2 cover(vec2 uv, vec2 size, vec2 focus) {
  float screen = uResolution.x / uResolution.y;
  float image = size.x / size.y;
  vec2 scale = screen > image ? vec2(1.0, image / screen) : vec2(screen / image, 1.0);
  vec2 centre = clamp(focus, scale * 0.5, 1.0 - scale * 0.5);
  return (uv - 0.5) * scale + centre;
}

// A golden-angle disc over a coarse mip level: wide blur for a dozen taps.
vec3 soft(sampler2D tex, vec2 uv, float amount) {
  if (amount < 0.002) return texture(tex, uv).rgb;
  float lod = amount * 5.0;
  vec2 radius = amount * 0.045 * vec2(uResolution.y / uResolution.x, 1.0);
  vec3 sum = textureLod(tex, uv, lod).rgb;
  for (int i = 1; i <= 12; i++) {
    float t = float(i);
    float angle = t * 2.39996323;
    float r = sqrt(t / 12.0);
    sum += textureLod(tex, uv + vec2(cos(angle), sin(angle)) * r * radius, lod).rgb;
  }
  return sum / 13.0;
}

void main() {
  vec2 flow = texture(uFlow, vUv).rg * 2.0 - 1.0;
  vec2 uv = vec2(vUv.x, 1.0 - vUv.y) - vec2(flow.x, -flow.y) * uFlowStrength;
  float n = noise(uv * 2.6 + uTime * 0.04);
  float swell = sin(uMix * PI);
  vec2 push = (vec2(n, noise(uv * 2.6 + 9.0)) - 0.5) * 0.22;

  float blur = clamp(uBlur + swell * 0.75, 0.0, 1.0);
  // The outgoing image drifts closer as it leaves; the incoming one settles back from a closer view.
  vec2 fromUv = (uv - 0.5) / (1.0 + 0.12 * uMix) + 0.5;
  vec2 toUv = (uv - 0.5) / (1.12 - 0.12 * uMix) + 0.5;
  vec3 from = soft(uFrom, cover(fromUv + push * uMix, uFromSize, uFromFocus), blur);
  vec3 to = soft(uTo, cover(toUv - push * (1.0 - uMix), uToSize, uToFocus), blur);

  float edge = clamp(uMix + (n - 0.5) * 0.9 * swell, 0.0, 1.0);
  vec3 color = mix(from, to, smoothstep(0.0, 1.0, edge));

  // Slow breathing so a still image never looks frozen.
  color *= 1.0 + (noise(uv * 1.4 - uTime * 0.03) - 0.5) * 0.06;
  color *= 1.0 + length(flow) * 0.12;
  color *= 1.0 - uDim;
  outColor = vec4(color, 1.0);
}`

interface SceneState {
  from: number
  to: number
  mix: number
  blur: number
}

function compile(gl: WebGL2RenderingContext, type: number, source: string) {
  const shader = gl.createShader(type)
  if (!shader) return null
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  return gl.getShaderParameter(shader, gl.COMPILE_STATUS) ? shader : null
}

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image()
    image.decoding = "async"
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error(`scene image failed to load: ${src}`))
    image.src = src
  })
}

/** Rasterises through a 2D canvas first: vector sources have no intrinsic pixels to upload. */
function rasterise(image: HTMLImageElement) {
  const canvas = document.createElement("canvas")
  const width = image.naturalWidth || 1600
  const height = image.naturalHeight || 1000
  const scale = Math.min(1, 2048 / Math.max(width, height))
  canvas.width = Math.round(width * scale)
  canvas.height = Math.round(height * scale)
  canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height)
  return canvas
}

export function SceneCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [fallback, setFallback] = useState<number | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const { gsap, ScrollTrigger } = motion()
    const reduced = prefersReducedMotion()
    const state: SceneState = { from: 0, to: 0, mix: 0, blur: reduced ? 0 : 1 }
    let disposed = false
    let frame = 0
    let draw: (() => void) | undefined

    const show = (index: number) => {
      if (index === state.to) return
      setFallback((current) => (current === null ? current : index))
      gsap.killTweensOf(state, "mix")
      // Mid-transition, start the new one from whichever image is more visible.
      if (state.mix > 0.5) state.from = state.to
      state.to = index
      state.mix = 0
      if (reduced) {
        state.from = index
        draw?.()
        return
      }
      gsap.to(state, {
        mix: 1,
        duration: 1.6,
        ease: "power2.inOut",
        onComplete: () => {
          state.from = index
          state.mix = 0
        },
      })
    }

    const triggers = [...document.querySelectorAll<HTMLElement>("[data-scene]")].map((el) =>
      ScrollTrigger.create({
        trigger: el,
        start: "top 55%",
        end: "bottom 55%",
        onToggle: (self) => {
          if (self.isActive) show(Number(el.dataset.scene))
        },
      }),
    )

    // The hero opens out of focus and sharpens as the reader starts to scroll.
    const hero = document.querySelector<HTMLElement>("[data-scene-focus]")
    const focus =
      hero && !reduced
        ? gsap.fromTo(
            state,
            { blur: 1 },
            {
              blur: 0,
              ease: "none",
              scrollTrigger: { trigger: hero, start: "top top", end: "40% top", scrub: true },
            },
          )
        : undefined

    const gl = canvas.getContext("webgl2", { antialias: false, alpha: false })
    const program = gl?.createProgram()
    const vertex = gl ? compile(gl, gl.VERTEX_SHADER, VERTEX) : null
    const fragment = gl ? compile(gl, gl.FRAGMENT_SHADER, FRAGMENT) : null
    const flowProgram = gl?.createProgram()
    const flowFragment = gl ? compile(gl, gl.FRAGMENT_SHADER, FLOW_FRAGMENT) : null
    if (!gl || !program || !vertex || !fragment || !flowProgram || !flowFragment) {
      setFallback(0)
    } else {
      // Both programs draw the same full-screen triangle, so they share one attribute slot.
      for (const [target, shader] of [
        [program, fragment],
        [flowProgram, flowFragment],
      ] as const) {
        gl.attachShader(target, vertex)
        gl.attachShader(target, shader)
        gl.bindAttribLocation(target, 0, "position")
        gl.linkProgram(target)
      }
      gl.useProgram(program)

      const quad = gl.createBuffer()
      gl.bindBuffer(gl.ARRAY_BUFFER, quad)
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
      gl.enableVertexAttribArray(0)
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)

      const uniform = (name: string) => gl.getUniformLocation(program, name)
      const uniforms = {
        from: uniform("uFrom"),
        to: uniform("uTo"),
        resolution: uniform("uResolution"),
        fromSize: uniform("uFromSize"),
        toSize: uniform("uToSize"),
        fromFocus: uniform("uFromFocus"),
        toFocus: uniform("uToFocus"),
        mix: uniform("uMix"),
        blur: uniform("uBlur"),
        dim: uniform("uDim"),
        time: uniform("uTime"),
        flow: uniform("uFlow"),
        flowStrength: uniform("uFlowStrength"),
      }
      const flowUniform = (name: string) => gl.getUniformLocation(flowProgram, name)
      const flowUniforms = {
        previous: flowUniform("uPrevious"),
        texel: flowUniform("uTexel"),
        pointer: flowUniform("uPointer"),
        velocity: flowUniform("uVelocity"),
        aspect: flowUniform("uAspect"),
        stir: flowUniform("uStir"),
      }

      // Two copies of the wake: each frame reads one and writes the other.
      const still = new Uint8Array(FLOW_SIZE * FLOW_SIZE * 4).fill(128)
      const flowTargets = [0, 1].map(() => {
        const texture = gl.createTexture()
        gl.bindTexture(gl.TEXTURE_2D, texture)
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          gl.RGBA,
          FLOW_SIZE,
          FLOW_SIZE,
          0,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          still,
        )
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
        const framebuffer = gl.createFramebuffer()
        gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer)
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0)
        return { texture, framebuffer }
      })
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      let flowRead = 0

      const pointer = { x: 0.5, y: 0.5, dx: 0, dy: 0, known: false, moved: false }
      const onPointerMove = (event: PointerEvent) => {
        const x = event.clientX / window.innerWidth
        const y = 1 - event.clientY / window.innerHeight
        if (pointer.known) {
          pointer.dx += (x - pointer.x) / FLOW_FULL_SPEED
          pointer.dy += (y - pointer.y) / FLOW_FULL_SPEED
          pointer.moved = true
        }
        pointer.x = x
        pointer.y = y
        pointer.known = true
      }
      if (!reduced) window.addEventListener("pointermove", onPointerMove, { passive: true })

      const stepFlow = () => {
        const source = flowTargets[flowRead]!
        const target = flowTargets[1 - flowRead]!
        gl.useProgram(flowProgram)
        gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer)
        gl.viewport(0, 0, FLOW_SIZE, FLOW_SIZE)
        gl.activeTexture(gl.TEXTURE2)
        gl.bindTexture(gl.TEXTURE_2D, source.texture)
        gl.uniform1i(flowUniforms.previous, 2)
        gl.uniform2f(flowUniforms.texel, 1 / FLOW_SIZE, 1 / FLOW_SIZE)
        gl.uniform2f(flowUniforms.pointer, pointer.x, pointer.y)
        gl.uniform2f(flowUniforms.velocity, pointer.dx, pointer.dy)
        gl.uniform1f(flowUniforms.aspect, canvas.width / Math.max(1, canvas.height))
        gl.uniform1f(flowUniforms.stir, pointer.moved ? 1 : 0)
        gl.drawArrays(gl.TRIANGLES, 0, 3)
        pointer.dx = 0
        pointer.dy = 0
        pointer.moved = false
        flowRead = 1 - flowRead
        gl.bindFramebuffer(gl.FRAMEBUFFER, null)
        gl.viewport(0, 0, canvas.width, canvas.height)
        gl.useProgram(program)
      }

      const textures: (
        | {
            texture: WebGLTexture
            width: number
            height: number
            focusX: number
            focusY: number
            dim: number
          }
        | undefined
      )[] = []
      // Chapters share images, so each file is fetched, decoded and uploaded once. The hero's
      // goes first; the rest wait for it, so they never compete with the first paint.
      const sources = [...new Set(LANDING_SCENES.map((scene) => scene.src))]
      const screenPixels = window.innerWidth * (window.devicePixelRatio || 1)
      const upload = (src: string) => {
        const first = LANDING_SCENES.find((scene) => scene.src === src)
        if (!first) return Promise.resolve()
        const { src: address, srcSet } = sceneImage(first)
        return loadImage(pickFromSrcSet(srcSet, screenPixels, address))
          .then((image) => {
            if (disposed) return
            const source = rasterise(image)
            const texture = gl.createTexture()
            gl.bindTexture(gl.TEXTURE_2D, texture)
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source)
            gl.generateMipmap(gl.TEXTURE_2D)
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT)
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT)
            LANDING_SCENES.forEach((scene, index) => {
              if (scene.src !== src) return
              textures[index] = {
                texture,
                width: source.width,
                height: source.height,
                focusX: scene.focusX,
                focusY: scene.focusY,
                dim: scene.dim,
              }
              if (index === state.to) canvas.dataset.ready = ""
            })
          })
          .catch(() => {
            // A missing image leaves that chapter on the previous one.
          })
      }
      const [heroSource, ...laterSources] = sources
      void (heroSource ? upload(heroSource) : Promise.resolve()).then(() => {
        for (const src of laterSources) void upload(src)
      })

      const resize = () => {
        // The images are soft backdrops about 1200px wide: past this many pixels the canvas
        // only costs more to fill, so large and dense screens draw below their native size.
        const area = Math.max(1, canvas.clientWidth * canvas.clientHeight)
        const ratio = Math.min(
          window.devicePixelRatio || 1,
          1.5,
          Math.sqrt(MAX_CANVAS_PIXELS / area),
        )
        canvas.width = Math.round(canvas.clientWidth * ratio)
        canvas.height = Math.round(canvas.clientHeight * ratio)
        gl.viewport(0, 0, canvas.width, canvas.height)
      }
      resize()
      window.addEventListener("resize", resize)

      const started = performance.now()
      draw = () => {
        const from = textures[state.from] ?? textures[state.to]
        const to = textures[state.to] ?? from
        if (!from || !to) return
        if (!reduced) stepFlow()
        gl.activeTexture(gl.TEXTURE2)
        gl.bindTexture(gl.TEXTURE_2D, flowTargets[flowRead]!.texture)
        gl.uniform1i(uniforms.flow, 2)
        gl.uniform1f(uniforms.flowStrength, reduced ? 0 : FLOW_DISTORTION)
        gl.activeTexture(gl.TEXTURE0)
        gl.bindTexture(gl.TEXTURE_2D, from.texture)
        gl.activeTexture(gl.TEXTURE1)
        gl.bindTexture(gl.TEXTURE_2D, to.texture)
        gl.uniform1i(uniforms.from, 0)
        gl.uniform1i(uniforms.to, 1)
        gl.uniform2f(uniforms.resolution, canvas.width, canvas.height)
        gl.uniform2f(uniforms.fromSize, from.width, from.height)
        gl.uniform2f(uniforms.toSize, to.width, to.height)
        gl.uniform2f(uniforms.fromFocus, from.focusX, from.focusY)
        gl.uniform2f(uniforms.toFocus, to.focusX, to.focusY)
        gl.uniform1f(uniforms.mix, state.mix)
        gl.uniform1f(uniforms.blur, state.blur)
        gl.uniform1f(uniforms.dim, from.dim + (to.dim - from.dim) * state.mix)
        gl.uniform1f(uniforms.time, (performance.now() - started) / 1000)
        gl.drawArrays(gl.TRIANGLES, 0, 3)
      }

      // While an image is changing or the pointer's wake is still moving, every frame is
      // drawn. Otherwise only the slow breathing is left, and every other frame is enough.
      let lastBlur = state.blur
      let activeUntil = 0
      let skipped = false
      const loop = (now = performance.now()) => {
        if (pointer.moved || state.mix > 0 || state.blur !== lastBlur) {
          activeUntil = now + WAKE_SETTLE_MS
        }
        lastBlur = state.blur
        if (now < activeUntil || skipped) {
          draw?.()
          skipped = false
        } else {
          skipped = true
        }
        if (!reduced && !document.hidden) frame = requestAnimationFrame(loop)
      }
      const resume = () => {
        cancelAnimationFrame(frame)
        loop()
      }
      // Reduced motion draws on demand; images arrive late, so draw a few times while they load.
      const settle = reduced ? window.setInterval(() => draw?.(), 400) : 0
      loop()
      document.addEventListener("visibilitychange", resume)

      return () => {
        disposed = true
        cancelAnimationFrame(frame)
        window.clearInterval(settle)
        window.removeEventListener("resize", resize)
        window.removeEventListener("pointermove", onPointerMove)
        document.removeEventListener("visibilitychange", resume)
        for (const trigger of triggers) trigger.kill()
        focus?.scrollTrigger?.kill()
        focus?.kill()
        gsap.killTweensOf(state)
        gl.getExtension("WEBGL_lose_context")?.loseContext()
      }
    }

    return () => {
      disposed = true
      for (const trigger of triggers) trigger.kill()
      focus?.scrollTrigger?.kill()
      focus?.kill()
      gsap.killTweensOf(state)
    }
  }, [])

  return (
    <div className="landing-scene" aria-hidden="true">
      {fallback === null ? (
        <canvas ref={canvasRef} className="landing-scene-canvas" />
      ) : (
        LANDING_SCENES.map((scene, index) => (
          <NextImage
            key={scene.id}
            src={scene.src}
            alt=""
            fill
            sizes={SCENE_SIZES}
            priority={index === 0}
            className="landing-scene-still"
            style={{
              objectPosition: `${scene.focusX * 100}% ${scene.focusY * 100}%`,
              filter: `brightness(${1 - scene.dim})`,
            }}
            data-active={index === fallback ? "" : undefined}
          />
        ))
      )}
    </div>
  )
}
