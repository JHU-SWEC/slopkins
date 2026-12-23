import { stripJpegMetadata } from "@slopkins/core/ranking/jpeg";
import { LONGEST_SIDE, MEAL_PHOTO_BUCKET, mealPhotoSrc, QUALITY } from "@slopkins/core/ranking/photo";
import { File } from "expo-file-system";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { Alert, Linking } from "react-native";
import { SUPABASE_URL } from "./env";
import { supabase } from "./supabase";

export type PickedPhoto = { uri: string; width: number; height: number };

/** The system photo picker, which needs no permission. Null when it's closed without picking. */
export async function choosePhoto(options: ImagePicker.ImagePickerOptions = {}): Promise<PickedPhoto | null> {
  const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], exif: false, ...options });
  return result.canceled ? null : result.assets[0];
}

/** Asks for the camera only now that it's wanted. */
export async function takePhoto(options: ImagePicker.ImagePickerOptions = {}): Promise<PickedPhoto | null> {
  const { granted, canAskAgain } = await ImagePicker.requestCameraPermissionsAsync();
  if (!granted) {
    if (!canAskAgain) {
      Alert.alert("Camera is off", "Turn on the camera for Slopkins in Settings, or choose a photo instead.", [
        { text: "Not now", style: "cancel" },
        { text: "Open Settings", onPress: () => void Linking.openSettings() },
      ]);
    }
    return null;
  }
  const result = await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], exif: false, ...options });
  return result.canceled ? null : result.assets[0];
}

/** Shrinks a photo to `longest` px, turns HEIC into JPEG and takes out where it was taken. */
export async function shrinkPhoto(photo: PickedPhoto, longest = LONGEST_SIDE): Promise<Uint8Array> {
  const context = ImageManipulator.manipulate(photo.uri);
  if (Math.max(photo.width, photo.height) > longest) {
    context.resize(photo.width >= photo.height ? { width: longest } : { height: longest });
  }
  const image = await context.renderAsync();
  const { uri } = await image.saveAsync({ compress: QUALITY, format: SaveFormat.JPEG });
  const file = new File(uri);
  const bytes = new Uint8Array(await file.arrayBuffer());
  try {
    file.delete();
  } catch {
    // iOS clears this folder on its own.
  }
  return stripJpegMetadata(bytes);
}

/** Uploads a meal photo and returns its path, `<user id>/<timestamp>.jpg`. */
export async function uploadMealPhoto(photo: PickedPhoto, userId: string): Promise<string> {
  const body = await shrinkPhoto(photo);
  const path = `${userId}/${Date.now()}.jpg`;
  const { error } = await supabase.storage.from(MEAL_PHOTO_BUCKET).upload(path, body, { contentType: "image/jpeg" });
  if (error) throw error;
  return path;
}

/** Deletes an uploaded photo that never made it onto a post. */
export const discardPhoto = (path: string) => void supabase.storage.from(MEAL_PHOTO_BUCKET).remove([path]).catch(() => {});

export const photoUrl = (path: string) => mealPhotoSrc(SUPABASE_URL, path);

/** Uploads a profile photo and returns its path, `<user id>/<timestamp>.jpg`. */
export async function uploadAvatar(photo: PickedPhoto, userId: string): Promise<string> {
  const path = `${userId}/${Date.now()}.jpg`;
  const { error } = await supabase.storage.from("avatars").upload(path, await shrinkPhoto(photo, 512), { contentType: "image/jpeg" });
  if (error) throw error;
  return path;
}
