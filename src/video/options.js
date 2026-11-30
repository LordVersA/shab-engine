import { getInputProps, getRemotionEnvironment } from 'remotion';

// motion-blur samples per frame: when rendering, picked per frame from the on-screen motion (E.scan: 1 when still, up to 6); 1 in the studio.
// --props='{"mb":1}' forces a count (fast drafts); a shot's own sh.mb wins. --props='{"qa":1}' = QA draft (tools/qa.sh): labels + flag markers, report in the log
export const IP = getInputProps(),
	MB = IP.mb ?? (getRemotionEnvironment().isRendering ? null : 1),
	QA = !!IP.qa;
export const THUMB = IP.thumb; // --props='{"thumb":["Title","badge"]}' = thumbnail still (tools/yt_upload.py): title card held on, no captions
