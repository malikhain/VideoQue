"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.parseIsoDuration = parseIsoDuration;
const durationRegex = /PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/;
function parseIsoDuration(duration) {
    const match = durationRegex.exec(duration);
    if (!match)
        return 0;
    const hours = Number(match[1] ?? 0);
    const minutes = Number(match[2] ?? 0);
    const seconds = Number(match[3] ?? 0);
    return hours * 3600 + minutes * 60 + seconds;
}
