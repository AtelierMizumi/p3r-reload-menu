// provenance: shader:MB_CH_OlOpCamp/res0_shader0_e0_Vertex
#ifdef USE_SKINNING
uniform mat4 bindMatrix;
uniform mat4 bindMatrixInverse;
uniform highp sampler2D boneTexture;

mat4 getBoneMatrix(const in float i) {
  int size = textureSize(boneTexture, 0).x;
  int j = int(i) * 4;
  int x = j % size;
  int y = j / size;
  vec4 v1 = texelFetch(boneTexture, ivec2(x, y), 0);
  vec4 v2 = texelFetch(boneTexture, ivec2(x + 1, y), 0);
  vec4 v3 = texelFetch(boneTexture, ivec2(x + 2, y), 0);
  vec4 v4 = texelFetch(boneTexture, ivec2(x + 3, y), 0);
  return mat4(v1, v2, v3, v4);
}
#endif

uniform float u_LineWidthNear;
uniform float u_LineWidthFar;
uniform float u_LineWidthViewBias;
uniform float u_LineWidthLightBias;
uniform vec3 u_LightDir;

out vec2 v_Uv;

void main() {
  v_Uv = uv;

  vec3 localPos = position;
  vec3 localNorm = normal;

#ifdef USE_SKINNING
  mat4 boneMatX = getBoneMatrix(skinIndex.x);
  mat4 boneMatY = getBoneMatrix(skinIndex.y);
  mat4 boneMatZ = getBoneMatrix(skinIndex.z);
  mat4 boneMatW = getBoneMatrix(skinIndex.w);

  vec4 skinVertex = bindMatrix * vec4(localPos, 1.0);
  vec4 skinned = (boneMatX * skinVertex) * skinWeight.x
               + (boneMatY * skinVertex) * skinWeight.y
               + (boneMatZ * skinVertex) * skinWeight.z
               + (boneMatW * skinVertex) * skinWeight.w;
  localPos = (bindMatrixInverse * skinned).xyz;

  mat4 skinMatrix = (boneMatX * skinWeight.x)
                  + (boneMatY * skinWeight.y)
                  + (boneMatZ * skinWeight.z)
                  + (boneMatW * skinWeight.w);
  localNorm = mat3(bindMatrixInverse * skinMatrix * bindMatrix) * localNorm;
#endif

  vec4 worldPos = modelMatrix * vec4(localPos, 1.0);
  vec3 worldNorm = normalize(mat3(modelMatrix) * localNorm);
  vec4 viewPos = viewMatrix * worldPos;
  vec3 viewNorm = normalize(mat3(viewMatrix) * worldNorm);

  float distFactor = clamp(abs(viewPos.z) * 0.00127324, 0.0, 1.0);
  float widthBase = mix(u_LineWidthNear, u_LineWidthFar, distFactor);
  float viewFactor = min(abs(viewNorm.x), abs(viewNorm.y)) * u_LineWidthViewBias;
  float lightFactor = clamp(dot(worldNorm, normalize(u_LightDir)) + 1.0, 0.0, 1.0) * u_LineWidthLightBias;
  float extrude = (viewFactor * lightFactor + 1.0) * widthBase;

  vec3 extrudedWorld = worldPos.xyz + (worldNorm * extrude);
  gl_Position = projectionMatrix * viewMatrix * vec4(extrudedWorld, 1.0);
}
