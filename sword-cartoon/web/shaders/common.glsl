// u[0..3] view projection, u[4..7] sword model, u[8..11] light, u[12] eye and time,
// u[13] key and glint height, u[14] fill and pulse, u[15] rim and lean, u[16] right and aspect, u[17] up.
uniform vec4 u[18];

#define VIEW_PROJECTION mat4(u[0], u[1], u[2], u[3])
#define SWORD mat4(u[4], u[5], u[6], u[7])
#define LIGHT mat4(u[8], u[9], u[10], u[11])
