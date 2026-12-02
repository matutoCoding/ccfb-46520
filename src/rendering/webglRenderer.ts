/**
 * WebGL2 琴面渲染器
 *
 * 自写着色,不使用任何贴图素材库:
 * - 大漆基色(深褐黑)+ 老化暖色偏移(colorAging)
 * - 光泽 gloss 驱动高光锐度与强度
 * - 包浆 patina 叠加温润半透明层、整体提亮柔化
 * - 磨损 wear 在琴边/常触区域减光、露出下层灰胎色
 * - 裂纹纹理(R=遮罩 G=深度 B=年代)在漆面上刻出暗裂并轻微扰动法线
 */

import type { BodyParams, FinishState } from '../types';
import { buildQinGeometry, type QinGeometry } from './qinGeometry';
import { rasterizeCracks, uploadTexture } from './crackTexture';
import { mat4LookAt, mat4Multiply, mat4Perspective, mat4RotateX, mat4RotateY, type Mat4 } from './math';
import type { SimulationResult } from '../types';

const VERT = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec2 aUv;
uniform mat4 uMVP;
out vec2 vUv;
out vec3 vWorld;
void main() {
  vUv = aUv;
  vWorld = aPos;
  gl_Position = uMVP * vec4(aPos, 1.0);
}`;

const FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
in vec3 vWorld;
out vec4 outColor;

uniform sampler2D uCrack;
uniform vec4 uFinish;   // x=gloss y=patina z=wear w=colorAging
uniform vec3 uBaseColor;
uniform float uTime;     // 保留:细微呼吸光(确定性,无随机)

// 裂纹纹理采样
vec3 sampleCrack(vec2 uv) {
  return texture(uCrack, uv).rgb;
}

void main() {
  vec3 crack = sampleCrack(vUv);
  float crackMask = crack.r;      // 0~1
  float crackDepth = crack.g;     // 0~1
  float crackAge = crack.b;       // 0~1 越早形成越老

  float gloss = uFinish.x;
  float patina = uFinish.y;
  float wear = uFinish.z;
  float aging = uFinish.w;

  // ---- 大漆基色与老化 ----
  vec3 freshLacquer = uBaseColor;
  // 老化:向暖褐方向偏移、整体褪亮
  vec3 agedLacquer = freshLacquer * vec3(1.18, 1.02, 0.82) + vec3(0.05, 0.025, 0.0);
  vec3 lacquer = mix(freshLacquer, agedLacquer, aging);

  // ---- 包浆:温润、半透明提亮、偏蜜色 ----
  vec3 patinaColor = vec3(0.32, 0.22, 0.1);
  lacquer = mix(lacquer, lacquer * 0.85 + patinaColor * 0.35, patina * 0.55);

  // ---- 简单定向光 + 视角高光 ----
  // 由世界坐标构造一个确定性的法线(琴面朝上,边缘略倾)
  vec3 n = normalize(vec3(-vWorld.x * 0.9, 1.0, -vWorld.z * 3.0));
  vec3 lightDir = normalize(vec3(0.45, 0.85, 0.55));
  float diff = clamp(dot(n, lightDir), 0.0, 1.0);
  vec3 viewDir = normalize(vec3(0.0, 0.0, 1.0) - vWorld);
  vec3 halfDir = normalize(lightDir + viewDir);
  float shininess = mix(6.0, 110.0, gloss);
  float spec = pow(clamp(dot(n, halfDir), 0.0, 1.0), shininess) * gloss * 0.9;

  // 环境光略亮并带冷暖梯度,让深漆弧面的形体可读
  float ambient = 0.5 + 0.12 * n.y;
  // 拱面中心补光:琴面中央(横向 uv≈0.5)略亮,凸显面板弧度
  float archFill = (1.0 - abs(vUv.x * 2.0 - 1.0)) * 0.16;
  vec3 color = lacquer * (ambient + 0.5 * diff + archFill);
  color += vec3(1.0, 0.95, 0.85) * spec;

  // ---- 磨损:边缘与高频区减光、显灰胎 ----
  float edge = smoothstep(0.78, 1.0, abs(vUv.x * 2.0 - 1.0));
  float touchZone = smoothstep(0.55, 0.95, vUv.y); // 琴头常触
  float wearMap = clamp(wear * (edge * 0.7 + touchZone * 0.5), 0.0, 1.0);
  vec3 groundColor = vec3(0.28, 0.22, 0.16); // 鹿角霜灰胎
  color = mix(color, groundColor, wearMap * 0.5);
  color *= 1.0 - wearMap * 0.25;

  // ---- 裂纹刻入 ----
  // 老裂纹颜色偏棕黑,新裂纹偏深黑
  vec3 freshCrack = vec3(0.015, 0.012, 0.01);
  vec3 oldCrack = vec3(0.09, 0.05, 0.025);
  vec3 crackColor = mix(freshCrack, oldCrack, crackAge);
  float crackStrength = crackMask * (0.55 + 0.45 * crackDepth);
  color = mix(color, crackColor, clamp(crackStrength, 0.0, 0.95));
  // 裂纹边缘轻微高光(开裂口的反光)
  float rim = crackMask * (1.0 - crackMask) * 4.0;
  color += rim * 0.12 * (0.4 + patina);

  // 确定性的微暗角,增加漆面体积感
  float vignette = 1.0 - 0.25 * dot(vUv - 0.5, vUv - 0.5) * 2.0;
  color *= clamp(vignette, 0.7, 1.0);

  outColor = vec4(color, 1.0);
}`;

function compile(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const sh = gl.createShader(type);
  if (!sh) throw new Error('无法创建 shader');
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh);
    gl.deleteShader(sh);
    throw new Error('Shader 编译失败: ' + log);
  }
  return sh;
}

export interface RenderOptions {
  yawDeg: number;
  pitchDeg: number;
  finish: FinishState;
  baseColor: [number, number, number];
}

export class QinRenderer {
  private gl: WebGL2RenderingContext;
  private program: WebGLProgram;
  private vao: WebGLVertexArrayObject;
  private vbo: WebGLBuffer;
  private ebo: WebGLBuffer;
  private geometry: QinGeometry;
  private crackTex: WebGLTexture | null = null;
  private uMVP: WebGLUniformLocation | null;
  private uFinish: WebGLUniformLocation | null;
  private uBase: WebGLUniformLocation | null;
  private uTime: WebGLUniformLocation | null;

  constructor(canvas: HTMLCanvasElement, body: BodyParams) {
    const gl = canvas.getContext('webgl2', { antialias: true, preserveDrawingBuffer: true });
    if (!gl) throw new Error('当前浏览器不支持 WebGL2');
    this.gl = gl;
    this.geometry = buildQinGeometry(body);

    const vs = compile(gl, gl.VERTEX_SHADER, VERT);
    const fs = compile(gl, gl.FRAGMENT_SHADER, FRAG);
    const prog = gl.createProgram();
    if (!prog) throw new Error('无法创建 program');
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error('Program 链接失败: ' + gl.getProgramInfoLog(prog));
    }
    this.program = prog;
    this.uMVP = gl.getUniformLocation(prog, 'uMVP');
    this.uFinish = gl.getUniformLocation(prog, 'uFinish');
    this.uBase = gl.getUniformLocation(prog, 'uBaseColor');
    this.uTime = gl.getUniformLocation(prog, 'uTime');

    const vao = gl.createVertexArray();
    if (!vao) throw new Error('无法创建 VAO');
    this.vao = vao;
    gl.bindVertexArray(vao);

    const vbo = gl.createBuffer();
    if (!vbo) throw new Error('无法创建 VBO');
    this.vbo = vbo;
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.geometry.vertices, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, 12);

    const ebo = gl.createBuffer();
    if (!ebo) throw new Error('无法创建 EBO');
    this.ebo = ebo;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ebo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, this.geometry.indices, gl.STATIC_DRAW);

    gl.enable(gl.DEPTH_TEST);
    gl.clearColor(0.07, 0.07, 0.085, 1);
  }

  /** 重建几何(造型参数变化时) */
  updateBody(body: BodyParams) {
    this.geometry = buildQinGeometry(body);
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.geometry.vertices, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ebo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, this.geometry.indices, gl.STATIC_DRAW);
  }

  /** 上传/更新裂纹纹理(时间轴拖动时调用) */
  updateCracks(result: SimulationResult | null, visibleYear: number, size: number) {
    const gl = this.gl;
    if (this.crackTex) gl.deleteTexture(this.crackTex);
    if (!result) {
      this.crackTex = uploadTexture(gl, new ImageData(size, size));
      return;
    }
    const img = rasterizeCracks(result, visibleYear);
    this.crackTex = uploadTexture(gl, img);
  }

  render(opts: RenderOptions) {
    const gl = this.gl;
    const canvas = gl.canvas as HTMLCanvasElement;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.floor(canvas.clientWidth * dpr));
    const h = Math.max(1, Math.floor(canvas.clientHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    gl.useProgram(this.program);
    gl.bindVertexArray(this.vao);

    const aspect = canvas.width / canvas.height;
    const fovy = (35 * Math.PI) / 180;
    const proj = mat4Perspective(fovy, aspect, 0.1, 100);
    // 动态相机距离:保证整张琴(半长 1,含旋转余量)在任何画幅下完整入镜
    const dist = (1.15 / Math.tan(fovy / 2)) * Math.max(1, 0.62 / aspect);
    const view = mat4LookAt([0, 0, dist], [0, 0, 0], [0, 1, 0]);
    const model = mat4Multiply(mat4RotateY((opts.yawDeg * Math.PI) / 180), mat4RotateX((opts.pitchDeg * Math.PI) / 180));
    const mvp: Mat4 = mat4Multiply(mat4Multiply(proj, view), model);
    gl.uniformMatrix4fv(this.uMVP, false, mvp);

    gl.uniform4f(this.uFinish, opts.finish.gloss, opts.finish.patina, opts.finish.wear, opts.finish.colorAging);
    gl.uniform3f(this.uBase, ...opts.baseColor);
    gl.uniform1f(this.uTime, 0);

    gl.activeTexture(gl.TEXTURE0);
    if (this.crackTex) gl.bindTexture(gl.TEXTURE_2D, this.crackTex);
    gl.uniform1i(gl.getUniformLocation(this.program, 'uCrack'), 0);

    gl.drawElements(gl.TRIANGLES, this.geometry.indexCount, gl.UNSIGNED_INT, 0);
  }

  /** 截图:返回 dataURL(preserveDrawingBuffer 已开启) */
  capture(): string {
    this.render({
      yawDeg: this.lastYaw,
      pitchDeg: this.lastPitch,
      finish: this.lastFinish,
      baseColor: this.lastBase,
    });
    return (this.gl.canvas as HTMLCanvasElement).toDataURL('image/png');
  }

  private lastYaw = 0;
  private lastPitch = 0;
  private lastFinish: FinishState = { gloss: 0.9, patina: 0, wear: 0, colorAging: 0 };
  private lastBase: [number, number, number] = [0.08, 0.03, 0.02];

  renderAndRemember(opts: RenderOptions) {
    this.lastYaw = opts.yawDeg;
    this.lastPitch = opts.pitchDeg;
    this.lastFinish = opts.finish;
    this.lastBase = opts.baseColor;
    this.render(opts);
  }

  dispose() {
    const gl = this.gl;
    gl.deleteProgram(this.program);
    gl.deleteBuffer(this.vbo);
    gl.deleteBuffer(this.ebo);
    gl.deleteVertexArray(this.vao);
    if (this.crackTex) gl.deleteTexture(this.crackTex);
  }
}
