// provenance: shader:MB_UI_2D_Caustics_00/res0_shader4_e10_Pixel
uniform sampler2D u_Mask_Texture;
uniform sampler2D u_T_UI_2D_Distortion_00_Nrm;
uniform sampler2D u_CausticsTex;

uniform vec4 u_CausticsColor_WC;
uniform vec2 u_Resolution;
uniform float u_Time;
uniform float u_Speed;
uniform float u_CausticsScale_WC;
uniform float u_Intensity_WC;
uniform float u_Castice_Alpha_Rate;
uniform float u_UseGamma;
uniform float u_U0;
uniform float u_V0;
uniform float u_U1;
uniform float u_V1;

in vec2 v_Uv;
in vec4 v_Color;
layout(location = 0) out vec4 fragColor;

void main() {
  float mask = texture(u_Mask_Texture, v_Uv).r;
  vec2 screenUv = (gl_FragCoord.xy / max(u_Resolution, vec2(1.0))) * max(u_CausticsScale_WC, 0.0001);
  vec2 noise = texture(u_T_UI_2D_Distortion_00_Nrm, screenUv).rg;

  float pan = (u_Time * u_Speed) - 0.07500000298023223876953125;
  float osc = (sin(fract(u_Speed * u_Time) * 6.283185482025146484375) + 1.0) * 0.5;
  vec2 causticUv = vec2(
    pan + screenUv.x + (noise.x * 0.1500000059604644775390625),
    pan + screenUv.y + osc + (noise.y * 0.1500000059604644775390625)
  );

  float cVal = texture(u_CausticsTex, causticUv).r;
  vec3 cLin = (vec3(cVal * 0.5) * u_CausticsColor_WC.rgb);
  cLin = (cLin * cLin) * u_Intensity_WC * mask;
  vec3 cGamma = vec3(
    cLin.r <= 0.0 ? 0.0 : pow(cLin.r, 0.4545449912548065185546875),
    cLin.g <= 0.0 ? 0.0 : pow(cLin.g, 0.4545449912548065185546875),
    cLin.b <= 0.0 ? 0.0 : pow(cLin.b, 0.4545449912548065185546875)
  );
  vec3 outRgb = (u_UseGamma >= 1.0 ? cGamma : cLin) * v_Color.rgb;
  float outAlpha = clamp(mix(u_Castice_Alpha_Rate * cVal, mask, 0.5), 0.0, 1.0);
  fragColor = vec4(max(outRgb, 0.0), outAlpha * v_Color.a);
}
