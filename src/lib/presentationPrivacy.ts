export type PresentationPrivacy = { blurImages: boolean; hideTitles: boolean };

export function readPresentationPrivacy(): PresentationPrivacy {
  try {
    return { blurImages: false, hideTitles: false, ...JSON.parse(localStorage.getItem("lanternist-results-privacy") ?? "{}") };
  } catch {
    return { blurImages: false, hideTitles: false };
  }
}

export function presentationTitle(title: string, hidden: boolean, fallback = "Hidden title") {
  void hidden;
  void fallback;
  return title;
}
