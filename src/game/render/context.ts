export interface Texture {
  readonly texture: WebGLTexture;
  readonly width: number;
  readonly height: number;
}

/** The canvas's WebGL 2. After a lost context everything made with it must be made anew. */
export class Context {
  readonly gl: WebGL2RenderingContext;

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
  }

  program(vertex: string, fragment: string): WebGLProgram {
    const { gl } = this;
    const program = gl.createProgram();
    for (const [type, source] of [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, fragment],
    ] as const) {
      const shader = gl.createShader(type);
      if (!shader) throw new Error('No shader: the context is lost.');
      gl.shaderSource(shader, source);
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
   * is shown small; 0 makes none. An `ImageBitmap` must be premultiplied already, as WebGL takes it
   * as it is.
   */
  texture(image: TexImageSource, smaller: number): Texture {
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
      smaller > 0 ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR,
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

  /** Puts another picture of the same size in a texture that has no smaller copies. */
  update({ texture }: Texture, image: TexImageSource): void {
    const { gl } = this;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, image);
  }
}
