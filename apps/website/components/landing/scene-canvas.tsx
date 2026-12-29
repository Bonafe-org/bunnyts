"use client"

// The fixed full-screen backdrop: one image per chapter, morphed into the next through blur and displacement.

import { useEffect, useRef, useState } from "react"
import { motion, prefersReducedMotion } from "@/lib/landing-motion"
import { LANDING_SCENES } from "@/lib/landing-scenes"

const VERTEX = `#version 300 es
in vec2 position;
out vec2 vUv;
void main() {
  vUv = position * 0.5 + 0.5;
  gl_Position = vec4(position, 0.0, 1.0);
}`

const FRAGMENT = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uFrom;
uniform sampler2D uTo;
uniform vec2 uResolution;
uniform vec2 uFromSize;
uniform vec2 uToSize;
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

// object-fit: cover, in UV space.
vec2 cover(vec2 uv, vec2 size) {
  float screen = uResolution.x / uResolution.y;
  float image = size.x / size.y;
  vec2 scale = screen > image ? vec2(1.0, image / screen) : vec2(screen / image, 1.0);
  return (uv - 0.5) * scale + 0.5;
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
  vec2 uv = vec2(vUv.x, 1.0 - vUv.y);
  float n = noise(uv * 2.6 + uTime * 0.04);
  float swell = sin(uMix * PI);
  vec2 push = (vec2(n, noise(uv * 2.6 + 9.0)) - 0.5) * 0.22;

  float blur = clamp(uBlur + swell * 0.75, 0.0, 1.0);
  vec3 from = soft(uFrom, cover(uv + push * uMix, uFromSize), blur);
  vec3 to = soft(uTo, cover(uv - push * (1.0 - uMix), uToSize), blur);

  float edge = clamp(uMix + (n - 0.5) * 0.9 * swell, 0.0, 1.0);
  vec3 color = mix(from, to, smoothstep(0.0, 1.0, edge));

  // Slow breathing so a still image never looks frozen.
  color *= 1.0 + (noise(uv * 1.4 - uTime * 0.03) - 0.5) * 0.06;
  color *= 1.0 - uDim;
  outColor = vec4(color, 1.0);
}`

interface SceneState {
  from: number
  to: number
  mix: number
  blur: number
  dim: number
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
    const state: SceneState = { from: 0, to: 0, mix: 0, blur: reduced ? 0 : 1, dim: 0.28 }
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
    if (!gl || !program || !vertex || !fragment) {
      setFallback(0)
    } else {
      gl.attachShader(program, vertex)
      gl.attachShader(program, fragment)
      gl.linkProgram(program)
      gl.useProgram(program)

      const quad = gl.createBuffer()
      gl.bindBuffer(gl.ARRAY_BUFFER, quad)
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
      const position = gl.getAttribLocation(program, "position")
      gl.enableVertexAttribArray(position)
      gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0)

      const uniform = (name: string) => gl.getUniformLocation(program, name)
      const uniforms = {
        from: uniform("uFrom"),
        to: uniform("uTo"),
        resolution: uniform("uResolution"),
        fromSize: uniform("uFromSize"),
        toSize: uniform("uToSize"),
        mix: uniform("uMix"),
        blur: uniform("uBlur"),
        dim: uniform("uDim"),
        time: uniform("uTime"),
      }

      const textures: ({ texture: WebGLTexture; width: number; height: number } | undefined)[] = []
      LANDING_SCENES.forEach((scene, index) => {
        loadImage(scene.src)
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
            textures[index] = { texture, width: source.width, height: source.height }
            if (index === state.to) canvas.dataset.ready = ""
          })
          .catch(() => {
            // A missing image leaves that chapter on the previous one.
          })
      })

      const resize = () => {
        const ratio = Math.min(window.devicePixelRatio || 1, 1.5)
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
        gl.activeTexture(gl.TEXTURE0)
        gl.bindTexture(gl.TEXTURE_2D, from.texture)
        gl.activeTexture(gl.TEXTURE1)
        gl.bindTexture(gl.TEXTURE_2D, to.texture)
        gl.uniform1i(uniforms.from, 0)
        gl.uniform1i(uniforms.to, 1)
        gl.uniform2f(uniforms.resolution, canvas.width, canvas.height)
        gl.uniform2f(uniforms.fromSize, from.width, from.height)
        gl.uniform2f(uniforms.toSize, to.width, to.height)
        gl.uniform1f(uniforms.mix, state.mix)
        gl.uniform1f(uniforms.blur, state.blur)
        gl.uniform1f(uniforms.dim, state.dim)
        gl.uniform1f(uniforms.time, (performance.now() - started) / 1000)
        gl.drawArrays(gl.TRIANGLES, 0, 3)
      }

      const loop = () => {
        draw?.()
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
          // A plain img: a decorative backdrop the browser decodes as-is, with nothing for next/image to optimise.
          <img
            key={scene.id}
            src={scene.src}
            alt=""
            className="landing-scene-still"
            data-active={index === fallback ? "" : undefined}
          />
        ))
      )}
    </div>
  )
}
