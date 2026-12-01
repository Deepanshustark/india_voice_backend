import { v2 as cloudinary } from "cloudinary";

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
  secure: true,
});

export function isCloudinaryConfigured() {
  return Boolean(
    process.env.CLOUDINARY_CLOUD_NAME &&
    process.env.CLOUDINARY_API_KEY &&
    process.env.CLOUDINARY_API_SECRET,
  );
}

export function uploadImageBuffer(
  buffer,
  { folder = "india-voice/images", originalName = "image" } = {},
) {
  if (!isCloudinaryConfigured())
    throw new Error(
      "Cloudinary is not configured. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET.",
    );
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder,
        resource_type: "image",
        use_filename: false,
        unique_filename: true,
      },
      (error, result) => {
        if (error) {
          console.error("[Cloudinary upload_stream failure]", {
            message: error?.message,
            http_code: error?.http_code,
            name: error?.name,
            error: error?.error,
            statusCode: error?.statusCode,
            response:
              error?.response?.body || error?.response?.data || error?.response,
          });

          return reject(error);
        }
        resolve({
          url: result.secure_url,
          publicId: result.public_id,
          format: result.format,
          bytes: result.bytes,
          originalName,
        });
      },
    );
    stream.end(buffer);
  });
}

export async function deleteCloudinaryImage(publicId) {
  if (!publicId) return { result: "not_found" };
  if (!isCloudinaryConfigured())
    throw new Error("Cloudinary is not configured.");
  return cloudinary.uploader.destroy(publicId, { resource_type: "image" });
}

export default cloudinary;
