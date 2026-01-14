import { BlobServiceClient } from "@azure/storage-blob";
import fs from "fs";

const AZURE_STORAGE_CONNECTION_STRING="DefaultEndpointsProtocol=https;AccountName=alphahub;AccountKey=o4hRcCylFFqkl/0QgJxIXfuOvz/Zu2+/bWUcmyj4Cmc6sS/sUgsLYTKg4Ai+WzlKma+ahL8XAvb1+AStWtzsQA==;EndpointSuffix=core.windows.net"
const AZURE_CONTAINER_NAME="user-uploads"

export const uploadToAzure = async (file) => {
  if (!AZURE_STORAGE_CONNECTION_STRING) {
    throw new Error("Azure Storage connection string not configured");
  }

  const blobServiceClient = BlobServiceClient.fromConnectionString(AZURE_STORAGE_CONNECTION_STRING);
  const containerClient = blobServiceClient.getContainerClient(AZURE_CONTAINER_NAME);

  // Ensure container exists
  await containerClient.createIfNotExists({ access: "container" });

  // Create a unique blob name
  const blobName = `${Date.now()}-${file.originalname}`;
  const blockBlobClient = containerClient.getBlockBlobClient(blobName);

  // Upload file stream
  const stream = fs.createReadStream(file.path);
  const uploadResponse = await blockBlobClient.uploadStream(stream, undefined, undefined, {
    blobHTTPHeaders: { blobContentType: file.mimetype },
  });

  // Remove the local temp file
  fs.unlinkSync(file.path);

  // Return the blob URL
  return blockBlobClient.url;
};
