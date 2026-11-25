// provenance: shader:MM_UI_Community_Text/res0_shader4_e15_Pixel
uniform sampler2D u_T_UI_Field_Day_Wave_Warp_00;
uniform sampler2D u_T_UI_Field_Day_Wave_Warp_01;
uniform sampler2D u_CTexture;
uniform sampler2D u_LTexture;
uniform sampler2D u_RTexture;

uniform float u_Time;
uniform float u_Alpha;
uniform float u_WaveSpeed;
uniform float u_ScaleWidth;
uniform float u_ScaleHight;
uniform float u_TextureNum;
uniform vec4 u_Color;

in vec2 v_Uv;
in vec4 v_Color;
layout(location = 0) out vec4 fragColor;

void main() {
  vec2 warpUv = vec2((u_Time * u_WaveSpeed) + v_Uv.x, v_Uv.y);
  float w0 = texture(u_T_UI_Field_Day_Wave_Warp_00, warpUv).r;
  float w1 = texture(u_T_UI_Field_Day_Wave_Warp_01, warpUv).r;

  float u = (u_ScaleWidth * w0) + v_Uv.x;
  float v = (u_ScaleHight * w1) + v_Uv.y;

  // Segment weights derived from TextureNum (1 = C only, 2 = L/R, 3 = L/C/R)
  float cSpan = (u_TextureNum >= 2.0 ? 0.0 : 1.0) * 0.33333334 + 0.33333334;
  float sideSpan = (u_TextureNum >= 1.0 ? 1.0 : 0.0) * 0.33333334;
  float total = max(sideSpan + cSpan, 0.0001);
  float cFrac = cSpan / total;
  float lStart = cFrac;
  float rStart = 1.0 - (sideSpan / total);

  float texC = texture(u_CTexture, vec2(u / max(cFrac, 0.0001), v)).r;
  float texL = texture(u_LTexture, vec2((u - lStart) / max(1.0 - lStart, 0.0001), v)).r;
  float texR = texture(u_RTexture, vec2((u - rStart) / max(1.0 - rStart, 0.0001), v)).r;

  float combined = max(texL + texC + texR, 0.0);
  vec3 col = max(u_Color.rgb, 0.0) * v_Color.rgb;
  float alpha = clamp(combined * u_Alpha * u_Color.a * v_Color.a, 0.0, 1.0);
  fragColor = vec4(col * alpha, alpha);
}
