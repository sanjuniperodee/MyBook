import type { Messages } from "..";

/** Plans: names, badges and what is included — in the shared dictionary and on the certificate (in the certificate’s language). */
export const plans: Messages["common"]["plans"] = {
  standard: {
    name: "Standard",
    features: ["You write the book yourself, guided by template questions", "Up to 40 pages and 20 photos", "AI chat assistant on the platform", "Spell checking at every stage", "Gift box", "Digital version (PDF)"],
  },
  basic: {
    name: "Basic",
    badge: "Popular",
    features: ["You write it yourself; a manager steps in if you need help", "Up to 120 pages and 60 photos", "Personal manager", "AI writing assistant: expands, shortens, helps you write", "AI chat assistant and spell checking", "Gift box and digital version (PDF)"],
  },
  premium: {
    name: "Premium",
    badge: "Top",
    features: ["An editor writes the book for you from your story", "No page limit, up to 140 photos", "Personal manager", "AI writing assistant and spell checking", "QR code: music or video in the book", "+1 extra copy as a gift", "Gift box and digital version (PDF)"],
  },
  digital: {
    name: "Digital",
    features: ["High-resolution PDF book", "A file ready to print at any print shop", "All chapters, photos and contents", "Access right after payment"],
  },
  hardcover: {
    name: "Hardcover",
    badge: "Popular choice",
    features: ["Hardcover binding, sewn pages", "Thick 150 g/m² paper", "Full-colour photo printing", "PDF version as a gift"],
  },
};
