"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.queueMarkPlayedSchema = exports.queueNextSchema = exports.queueRemoveSchema = exports.queueAddSchema = exports.roomJoinSchema = exports.roomCreateSchema = void 0;
const zod_1 = require("zod");
exports.roomCreateSchema = zod_1.z.object({
    name: zod_1.z.string().min(1).max(80)
});
exports.roomJoinSchema = zod_1.z.object({
    code: zod_1.z.string().regex(/^\d{6}$/),
    name: zod_1.z.string().min(1).max(40)
});
exports.queueAddSchema = zod_1.z.object({
    roomId: zod_1.z.string().min(1),
    video: zod_1.z.object({
        videoId: zod_1.z.string().min(1),
        title: zod_1.z.string().min(1),
        channelTitle: zod_1.z.string().min(1),
        thumbnail: zod_1.z.string().url(),
        durationSec: zod_1.z.number().int().positive()
    })
});
exports.queueRemoveSchema = zod_1.z.object({
    roomId: zod_1.z.string().min(1),
    queueItemId: zod_1.z.string().min(1)
});
exports.queueNextSchema = zod_1.z.object({
    roomId: zod_1.z.string().min(1)
});
exports.queueMarkPlayedSchema = zod_1.z.object({
    roomId: zod_1.z.string().min(1),
    queueItemId: zod_1.z.string().min(1)
});
