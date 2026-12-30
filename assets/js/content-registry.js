/* Perivelle Website Content registry (Stage 2B2).
   Single source of truth for the editable page-content fields that used
   to live in the legacy site_identity setting. Every existing
   site_identity field is retained exactly once, mapped to the page it
   belongs to; labels, defaults, max lengths and "where" notes are
   carried over unchanged from the admin identity editor
   (IDENTITY_TEXT / IDENTITY_IMAGES / IDENTITY_WHERE in admin-inline.js).

   Classic script: sets the PV_CONTENT_REGISTRY browser global.
   Node API routes import this file for its side effect and read
   globalThis.PV_CONTENT_REGISTRY (no build step, no exports).

   Empty value = not customized here; empty fields are omitted from
   stored content, never saved as "", so a lower-priority source
   (legacy site_identity, then the static default) still applies.
   An explicit reset is stored as null instead: null means "force the
   default, even over a legacy site_identity value". Absent and null
   are different states and every consumer (editor preview, publish
   result, public renderer) must resolve them the same way. */
(function () {
  "use strict";

  function text(key, label, max, def, where) {
    return { key: key, label: label, type: "text", max: max, default: def, where: where };
  }
  function area(key, label, max, def, where) {
    return { key: key, label: label, type: "textarea", max: max, default: def, where: where };
  }
  function image(key, label, def, maxBytes, accept, hint, where) {
    return {
      key: key, label: label, type: "image", max: 1000, default: def,
      hint: hint, where: where, maxBytes: maxBytes, accept: accept
    };
  }
  function heading(name, label, def, emLabel, emDef, where) {
    return [
      text("heading_" + name, label, 80, def, where),
      text("heading_" + name + "_em", emLabel, 60, emDef, where)
    ];
  }
  function sectionHeading(name, label, def, emLabel, emDef, section) {
    return heading(name, label, def, emLabel, emDef,
      "Big title at the top of the " + section + " section");
  }
  function lede(name, label, max, def, section) {
    return area("lede_" + name, label, max, def,
      "Sentence under the " + section + " heading");
  }

  var PAGES = [
    {
      key: "general", label: "General",
      fields: [
        text("brand_name", "Brand name", 40, "PERIVELLE", "Navbar, footer and welcome gate"),
        text("slogan", "Slogan", 60, "ETHEREAL SOUND EXPERIENCE", "Small line under the name in the navbar"),
        image("brand_icon_url", "Brand icon (navbar + player)", "pfp.webp", 512 * 1024,
          ["image/png", "image/webp", "image/jpeg", "image/avif"],
          "Square, at least 512×512, max 512 KB.", "navbar + player"),
        image("logo_mark_url", "Logo mark (footer / drawer / success)", "logo-mark.webp", 1024 * 1024,
          ["image/png", "image/webp", "image/avif"],
          "Transparent PNG/WebP, max 1 MB.", "footer / drawer / success"),
        image("favicon_url", "Favicon", "pfp.webp", 512 * 1024,
          ["image/png", "image/webp"],
          "Square, at least 512×512, max 512 KB. Browsers cache favicons hard; a change may take days to show.",
          "browser tab icon"),
        image("apple_touch_url", "Apple touch icon", "apple-touch-icon.webp", 256 * 1024,
          ["image/png"],
          "180×180 PNG, not transparent, max 256 KB.", "home-screen icon on iPhone/iPad")
      ]
    },
    {
      key: "welcome", label: "Welcome",
      fields: [
        text("gate_kick", "Welcome gate kicker", 60, "PERIVELLE STUDIO", "Small line above the welcome heading"),
        text("heading_gate", "Gate heading", 80, "Step inside", "Big title at the top of the Gate section"),
        text("heading_gate_em", "Gate accent", 60, "the session.", "Big title at the top of the Gate section"),
        area("gate_sub", "Welcome gate subtext", 200,
          "One page, one session, a record you can read and listen to at the same time. Press play to enter with sound.",
          "Paragraph on the welcome gate"),
        image("gate_icon_url", "Gate / empty-state icon", "assets/img/peek.webp", 1024 * 1024,
          ["image/png", "image/webp", "image/avif"],
          "Transparent PNG/WebP, max 1 MB.", "welcome gate & empty states")
      ]
    },
    {
      key: "home", label: "Home",
      fields: [
        area("hero_tagline", "Hero tagline", 140,
          "Custom music and sound design for VTubers and creators.",
          "Sentence under the Perivelle Studio hero title on Home")
      ].concat(
        sectionHeading("selected", "Selected heading", "The frames we",
          "Selected accent", "chose to show.", "Selected"),
        sectionHeading("services_glance", "Services glance heading", "The offer,",
          "Services glance accent", "at a glance.", "Services Glance"),
        [lede("services_glance", "Services glance lede", 200,
          "A compact index of what we make. The full list, deliverables, prices, and the way in, lives on the Services page.",
          "Services Glance")],
        sectionHeading("faq_preview", "FAQ preview heading", "A few things you",
          "FAQ preview accent", "might wonder.", "Faq Preview"),
        [
          text("cta_kicker", "CTA kicker", 40, "LAST TRACK · YOUR WORLD",
            "Small line above the bottom call-to-action")
        ],
        [
          text("cta_heading", "CTA heading", 80, "Your world is waiting for its",
            "Heading of the panel above the footer"),
          text("cta_heading_em", "CTA accent", 60, "sound.",
            "Heading of the panel above the footer")
        ],
        [
          area("cta_sub", "CTA subtext", 140,
            "Music, sound design, and more, made for your world.",
            "Sentence under the call-to-action heading"),
          text("cta_button", "CTA button", 30, "Make a Request",
            "Call-to-action button label"),
          image("cta_mascot_url", "CTA mascot", "mascot.webp", 1024 * 1024,
            ["image/png", "image/webp", "image/avif"],
            "Transparent PNG/WebP, max 1 MB.", "bottom call-to-action panel")
        ]
      )
    },
    {
      key: "studio", label: "Studio",
      fields: sectionHeading("studio", "Studio heading", "Small team.",
        "Studio accent", "Big sound.", "Studio").concat([
        lede("studio", "Studio lede", 200,
          "Different styles. Different stories. One studio.", "Studio")
      ])
    },
    {
      key: "footer", label: "Footer",
      fields: [
        area("footer_tagline", "Footer tagline", 140,
          "PERIVELLE STUDIO: Original audio for creators and the worlds they bring to life.",
          "Description in the footer"),
        text("copyright_name", "Copyright name", 60, "Perivelle Studio",
          "Footer copyright line (year is automatic)")
      ]
    },
    {
      key: "works", label: "Works",
      fields: sectionHeading("works", "Works heading", "Every world has a",
        "Works accent", "soundtrack.", "Works").concat([
        lede("works", "Works lede", 200,
          "Explore original music and custom audio crafted to bring each creator's identity, atmosphere, and story to life.",
          "Works")
      ])
    },
    {
      key: "services", label: "Services",
      fields: sectionHeading("services", "Services heading", "Pick a sound.",
        "Services accent", "We'll make it yours.", "Services").concat([
        lede("services", "Services lede", 200,
          "Scroll through the stack, every card carries its deliverables, its starting price, and the way in. Explore the details, or start a commission and we tailor the quote to your world.",
          "Services")
      ])
    },
    {
      key: "commission", label: "Commission",
      fields: sectionHeading("commission", "Commission heading", "Let's create something",
        "Commission accent", "made for your world.", "Commission").concat([
        lede("commission", "Commission lede", 300,
          "Tell us what you have in mind. Our team will review your brief, discuss the details with you on Discord, and prepare a personal quotation before your order is confirmed. Submitting a request is free and does not commit you to an order.",
          "Commission")
      ])
    },
    {
      key: "track", label: "Track",
      fields: sectionHeading("track", "Track heading", "Every step,",
        "Track accent", "beautifully in view.", "Track").concat([
        lede("track", "Track lede", 200,
          "Enter the Request ID from your confirmation message to check the latest progress of your commission.",
          "Track")
      ])
    },
    {
      key: "freebies", label: "Freebies",
      fields: sectionHeading("freebies", "Freebies heading", "Little sounds.",
        "Freebies accent", "Free to use.", "Freebies").concat([
        lede("freebies", "Freebies lede", 200,
          "Free sounds from Perivelle Studio. Press play on a track, check its usage notes, then download it for your world.",
          "Freebies")
      ])
    },
    {
      key: "faq", label: "FAQ",
      fields: sectionHeading("faq", "FAQ heading", "Before you",
        "FAQ accent", "choose.", "Faq").concat([
        lede("faq", "FAQ lede", 200,
          "No silly questions, only unasked ones. The short answers are here; your quotation confirms the exact scope for your project.",
          "Faq")
      ])
    },
    {
      key: "license", label: "License",
      fields: sectionHeading("license", "License heading", "Usage rights,",
        "License accent", "clearly defined.", "License").concat([
        lede("license", "License lede", 200,
          "What you may do with the music, and what we deliver, spelled out before you order.",
          "License")
      ])
    }
  ];

  function getPage(pageKey) {
    for (var i = 0; i < PAGES.length; i++) {
      if (PAGES[i].key === pageKey) return PAGES[i];
    }
    return null;
  }
  function getField(pageKey, fieldKey) {
    var page = getPage(pageKey);
    if (!page) return null;
    for (var i = 0; i < page.fields.length; i++) {
      if (page.fields[i].key === fieldKey) return page.fields[i];
    }
    return null;
  }
  function findField(fieldKey) {
    for (var i = 0; i < PAGES.length; i++) {
      var field = getField(PAGES[i].key, fieldKey);
      if (field) return { page: PAGES[i], field: field };
    }
    return null;
  }

  /* Strict allowlist validation for one page's content object.
     Unknown page/field, non-string value, over-max text and non-HTTPS
     image URLs are rejected. Values are trimmed; empty (or
     whitespace-only) fields are omitted from the returned value. */
  function validateContent(pageKey, content) {
    var page = getPage(pageKey);
    if (!page) return { ok: false, message: "Unknown content page.", value: null };
    if (!content || typeof content !== "object" || Array.isArray(content)) {
      return { ok: false, message: "Content must be an object.", value: null };
    }
    var value = {};
    var keys = Object.keys(content);
    for (var i = 0; i < keys.length; i++) {
      var field = getField(pageKey, keys[i]);
      if (!field) {
        return { ok: false, message: "Unknown " + page.label + " content field: " + keys[i] + ".", value: null };
      }
      var raw = content[keys[i]];
      if (raw === null) { /* explicit reset: force the default */
        value[field.key] = null;
        continue;
      }
      if (typeof raw !== "string") {
        return { ok: false, message: field.label + " must be text.", value: null };
      }
      var trimmed = raw.trim();
      if (!trimmed) continue;
      if (trimmed.length > field.max) {
        return {
          ok: false,
          message: field.label + " must be " + field.max + " characters or fewer.",
          value: null
        };
      }
      if (field.type === "image") {
        var parsed = null;
        try { parsed = new URL(trimmed); } catch (e) { parsed = null; }
        if (!parsed || parsed.protocol !== "https:") {
          return { ok: false, message: field.label + " must be a valid HTTPS image URL.", value: null };
        }
      }
      value[field.key] = trimmed;
    }
    return { ok: true, message: "", value: value };
  }

  /* Canonical stored form of one page's content: only registry
     fields, trimmed non-empty strings, and null for explicit resets.
     Anything else (unknown field, empty string, wrong type, invalid
     image URL) is dropped, i.e. treated as not customized. */
  function normalizeContent(pageKey, content) {
    var checked = validateContent(pageKey, isPlainObject(content) ? content : {});
    if (checked.ok) return checked.value;
    var page = getPage(pageKey);
    var out = {};
    if (!page || !isPlainObject(content)) return out;
    page.fields.forEach(function (field) {
      if (!(field.key in content)) return;
      var one = validateContent(pageKey, (function () {
        var single = {};
        single[field.key] = content[field.key];
        return single;
      })());
      if (one.ok && field.key in one.value) out[field.key] = one.value[field.key];
    });
    return out;
  }
  function isPlainObject(v) {
    return !!v && typeof v === "object" && !Array.isArray(v);
  }
  /* Draft-vs-published comparison on canonical forms, so key order,
     whitespace and absent-vs-empty never fake a difference, while an
     explicit reset (null) always differs from an absent field. */
  function contentEquals(pageKey, a, b) {
    var left = normalizeContent(pageKey, a);
    var right = normalizeContent(pageKey, b);
    var keys = {};
    Object.keys(left).forEach(function (k) { keys[k] = true; });
    Object.keys(right).forEach(function (k) { keys[k] = true; });
    return Object.keys(keys).every(function (k) {
      return (k in left) === (k in right) && left[k] === right[k];
    });
  }

  globalThis.PV_CONTENT_REGISTRY = {
    pages: PAGES,
    pageKeys: PAGES.map(function (page) { return page.key; }),
    getPage: getPage,
    getField: getField,
    findField: findField,
    validateContent: validateContent,
    normalizeContent: normalizeContent,
    contentEquals: contentEquals
  };
})();
