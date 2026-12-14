import multer from "multer";

const allowedTypes = new Set([
    "image/jpeg",
    "image/png",
    "image/webp"
]);

const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: 15 * 1024 * 1024,
        files: 4,
        fields: 30,
        fieldSize: 16 * 1024
    },
    fileFilter: (req, file, callback) => {
        if (!allowedTypes.has(file.mimetype)) {
            return callback(new Error("Upload JPG, PNG or WebP images only."));
        }
        callback(null, true);
    }
});

export const aiAdUpload = upload.fields([
    { name: "logo", maxCount: 1 },
    { name: "productImages", maxCount: 3 }
]);
