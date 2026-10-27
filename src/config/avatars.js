export const AVATAR_IDS = ["1", "2", "3", "4", "5"];

export const AVATAR_IMAGES = {
  "1": require("../assets/1.webp"),
  "2": require("../assets/2.webp"),
  "3": require("../assets/3.webp"),
  "4": require("../assets/4.webp"),
  "5": require("../assets/5.webp"),
};

export const getRandomAvatarId = () =>
  AVATAR_IDS[Math.floor(Math.random() * AVATAR_IDS.length)];

export const getAvatarSource = (avatarId) => {
  if (!avatarId) return AVATAR_IMAGES["1"];
  if (avatarId.startsWith("http")) return { uri: avatarId }; // custom uploaded photo
  return AVATAR_IMAGES[avatarId] || AVATAR_IMAGES["1"];
};