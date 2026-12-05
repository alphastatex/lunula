const target = document.querySelector("[data-shader=mesh]");

const canUseShader =
  target &&
  "WebGL2RenderingContext" in window &&
  matchMedia("(min-width: 900px)").matches &&
  !navigator.connection?.saveData;

if (canUseShader) {
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

  Promise.all([
    import("./vendor/paper-shaders/shader-mount.js"),
    import("./vendor/paper-shaders/shaders/mesh-gradient.js"),
    import("./vendor/paper-shaders/get-shader-color-from-string.js"),
  ])
    .then(
      ([
        { ShaderMount },
        { meshGradientFragmentShader },
        { getShaderColorFromString },
      ]) => {
        try {
          new ShaderMount(
            target,
            meshGradientFragmentShader,
            {
              u_colors: ["#6B4E71", "#D4A5A5", "#F5EDE466"].map(
                getShaderColorFromString,
              ),
              u_colorsCount: 3,
              u_distortion: 0.6,
              u_swirl: 0.35,
              u_grainMixer: 0.12,
              u_grainOverlay: 0,
              u_originX: 0.5,
              u_originY: 0.5,
              u_worldWidth: 0,
              u_worldHeight: 0,
              u_fit: 2,
              u_scale: 1,
              u_rotation: 0,
              u_offsetX: 0,
              u_offsetY: 0,
            },
            undefined,
            reduceMotion ? 0 : 0.25,
          );
        } catch {
          target.hidden = true;
        }
      },
    )
    .catch(() => {
      target.hidden = true;
    });
}
