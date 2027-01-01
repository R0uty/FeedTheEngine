export interface Texture {
  readonly texture: WebGLTexture;
  readonly width: number;
  readonly height: number;
}

export interface Vertices {
  readonly array: WebGLVertexArrayObject;
  readonly buffer: WebGLBuffer;
}

/** The canvas's WebGL 2. After a lost context everything made with it must be made anew. */
export class Context {
  readonly gl: WebGL2RenderingContext;
  /** By their source. Those that failed too, as each frame asks for them again. */
  readonly #programs = new Map<string, { program: WebGLProgram } | { error: unknown }>();
  /** Which vertices make the triangles of `drawQuads`, and for how many of them. */
  readonly #corners: WebGLBuffer;
  #quads = 0;

  /** Whether the processor draws, for lack of a graphics card. */
  readonly isSlow: boolean;

  constructor(canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: true,
      premultipliedAlpha: true,
      depth: false,
      stencil: false,
    });
    if (!gl) throw new Error('WebGL 2 is not available.');
    this.gl = gl;
    this.#corners = gl.createBuffer();
    // Without it, the name may be hidden behind a general one. Then the card counts as a real one.
    const names = gl.getExtension('WEBGL_debug_renderer_info');
    const driver = String(gl.getParameter(names ? names.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    this.isSlow = /swiftshader|llvmpipe/i.test(driver);
  }

  /** Whether the browser took it away. What is made meanwhile is nothing, or fails. */
  get isLost(): boolean {
    return this.gl.isContextLost();
  }

  /** For vertices of so many numbers in each attribute, one after the other. */
  vertices(sizes: readonly number[]): Vertices {
    const { gl } = this;
    const [array, buffer] = [gl.createVertexArray(), gl.createBuffer()];
    gl.bindVertexArray(array);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    const stride = sizes.reduce((sum, size) => sum + size, 0) * 4;
    let offset = 0;
    sizes.forEach((size, location) => {
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, size, gl.FLOAT, false, stride, offset);
      offset += size * 4;
    });
    gl.bindVertexArray(null);
    return { array, buffer };
  }

  /**
   * Draws rectangles from the bound vertex array. Each has four vertices: upper left, upper right,
   * lower left, lower right. Not as instances: without a graphics card each instance costs about as
   * much as a draw call of its own. Where there is a card, `times` draws all of them so often.
   */
  drawQuads(first: number, count: number, times = 1): void {
    const { gl } = this;
    // The vertex array remembers this buffer, but a new one does not know it yet.
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.#corners);
    if (first + count > this.#quads) {
      this.#quads = Math.max(first + count, this.#quads * 2, 1024);
      const corners = [0, 1, 2, 2, 1, 3];
      const indices = new Uint32Array(this.#quads * 6);
      for (let i = 0; i < indices.length; i++)
        indices[i] = Math.floor(i / 6) * 4 + (corners[i % 6] ?? 0);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
    }
    const [corners, from] = [count * 6, first * 6 * 4];
    if (times === 1) gl.drawElements(gl.TRIANGLES, corners, gl.UNSIGNED_INT, from);
    else gl.drawElementsInstanced(gl.TRIANGLES, corners, gl.UNSIGNED_INT, from, times);
  }

  /** Compiled only once, so whoever uses it must set all of its uniforms that may differ. */
  program(vertex: string, fragment: string): WebGLProgram {
    const source = vertex + fragment;
    let known = this.#programs.get(source);
    if (!known) {
      try {
        known = { program: this.#compile(vertex, fragment) };
      } catch (error) {
        known = { error };
      }
      this.#programs.set(source, known);
    }
    if ('error' in known) throw known.error;
    return known.program;
  }

  #compile(vertex: string, fragment: string): WebGLProgram {
    const { gl } = this;
    const program = gl.createProgram();
    for (const [type, text] of [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, fragment],
    ] as const) {
      const shader = gl.createShader(type);
      if (!shader) throw new Error('No shader: the context is lost.');
      gl.shaderSource(shader, text);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        throw new Error(`Shader: ${gl.getShaderInfoLog(shader)}`);
      }
      gl.attachShader(program, shader);
      // Freed together with the program.
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(`Program: ${gl.getProgramInfoLog(program)}`);
    }
    return program;
  }

  /**
   * Uploads a loaded picture with premultiplied alpha, read with `LINEAR`. `smaller` is how many
   * smaller copies of it are made, each half the size of the one before, to be read between when it
   * is shown small; 0 makes none. With `inSteps`, the nearest of them is read alone, which is quicker
   * without a graphics card. An `ImageBitmap` must be premultiplied already, as WebGL takes it
   * as it is.
   */
  texture(image: TexImageSource, smaller: number, inSteps = false): Texture {
    const { gl } = this;
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(
      gl.TEXTURE_2D,
      gl.TEXTURE_MIN_FILTER,
      smaller === 0 ? gl.LINEAR : inSteps ? gl.LINEAR_MIPMAP_NEAREST : gl.LINEAR_MIPMAP_LINEAR,
    );
    if (smaller > 0) {
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, smaller);
      gl.generateMipmap(gl.TEXTURE_2D);
    }
    const size =
      'naturalWidth' in image
        ? { width: image.naturalWidth, height: image.naturalHeight }
        : 'displayWidth' in image
          ? { width: image.displayWidth, height: image.displayHeight }
          : { width: Number(image.width), height: Number(image.height) };
    return { texture, ...size };
  }

  /** Beside the last column of the picture lies the first one. */
  repeat({ texture }: Texture): void {
    const { gl } = this;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  }

  /** Puts another picture of the same size in a texture that has no smaller copies. */
  update({ texture }: Texture, image: TexImageSource): void {
    const { gl } = this;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, image);
  }
}
