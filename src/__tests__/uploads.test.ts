import { describe, it, expect } from "vitest";
import { Attachment } from "@/models/Attachment";
import mongoose from "mongoose";

describe("Attachment Model & Cloudinary Upload Contracts", () => {
  it("should create attachment instance with required fields and default visibleToCustomer as false", () => {
    const ownerId = new mongoose.Types.ObjectId();
    const orderId = new mongoose.Types.ObjectId();
    const uploadedBy = new mongoose.Types.ObjectId();

    const attachment = new Attachment({
      ownerId,
      orderId,
      stage: "MANUFACTURING",
      kind: "PHOTO",
      url: "https://res.cloudinary.com/mock_cloud/image/upload/v12345/orders/order123/manufacturing/photo1.jpg",
      publicId: "orders/order123/manufacturing/photo1",
      resourceType: "image",
      caption: "50 Shuttering Plates Completed",
      uploadedBy,
    });

    expect(attachment.visibleToCustomer).toBe(false);
    expect(attachment.kind).toBe("PHOTO");
    expect(attachment.stage).toBe("MANUFACTURING");
    expect(attachment.url).toContain("res.cloudinary.com");
  });

  it("should allow marking attachment as visibleToCustomer for public tracking", () => {
    const attachment = new Attachment({
      ownerId: new mongoose.Types.ObjectId(),
      orderId: new mongoose.Types.ObjectId(),
      stage: "SHIPPING",
      kind: "BILTY",
      url: "https://res.cloudinary.com/mock_cloud/image/upload/bilty.jpg",
      publicId: "orders/bilty1",
      visibleToCustomer: true,
      uploadedBy: new mongoose.Types.ObjectId(),
    });

    expect(attachment.visibleToCustomer).toBe(true);
    expect(attachment.kind).toBe("BILTY");
  });
});

describe("File Upload Validation (Size & MIME Type)", () => {
  const validateUploadFile = (fileSize: number, mimeType: string) => {
    const MAX_SIZE = 10 * 1024 * 1024; // 10MB
    if (fileSize > MAX_SIZE) {
      return { valid: false, error: "File 10MB se badi nahi honi chahiye" };
    }
    const isImage = mimeType.startsWith("image/");
    const isPdf = mimeType === "application/pdf";
    if (!isImage && !isPdf) {
      return { valid: false, error: "Keval image (JPG, PNG) ya PDF document upload kar sakte hain" };
    }
    return { valid: true };
  };

  it("should accept valid JPEG, PNG and PDF files within 10MB", () => {
    expect(validateUploadFile(2 * 1024 * 1024, "image/jpeg").valid).toBe(true);
    expect(validateUploadFile(5 * 1024 * 1024, "image/png").valid).toBe(true);
    expect(validateUploadFile(8 * 1024 * 1024, "application/pdf").valid).toBe(true);
  });

  it("should reject files exceeding 10MB", () => {
    const elevenMb = 11 * 1024 * 1024;
    const result = validateUploadFile(elevenMb, "image/jpeg");
    expect(result.valid).toBe(false);
    expect(result.error).toContain("10MB se badi");
  });

  it("should reject non-image, non-pdf MIME types", () => {
    expect(validateUploadFile(1024, "application/x-msdownload").valid).toBe(false);
    expect(validateUploadFile(1024, "text/html").valid).toBe(false);
    expect(validateUploadFile(1024, "application/zip").valid).toBe(false);
  });

  it("should construct correct Cloudinary folder path by orderId and sanitized stage", () => {
    const orderId = "order_abc_123";
    const stage = "MANUFACTURING";
    const sanitizedStage = stage.toLowerCase().replace(/[^a-z0-9_-]/g, "");
    const folder = `orders/${orderId}/${sanitizedStage}`;

    expect(folder).toBe("orders/order_abc_123/manufacturing");
  });
});
