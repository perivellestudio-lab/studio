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

  /* Stage 2B-3 full text coverage. Tuple:
     [page, key, label, max, default, where, group, type].
     Static defaults are the exact current public text; dynamic
     templates keep {placeholders} for values supplied by code. */
  var EXTRA_FIELDS = [
    ["welcome", "welcome_enter_with_audio", "Welcome screen — ENTER WITH AUDIO", 60, "ENTER WITH AUDIO", "Welcome · Welcome screen · text", "Welcome screen", "text"],
    ["welcome", "welcome_enter_without_audio", "Welcome screen — ENTER WITHOUT AUDIO", 60, "ENTER WITHOUT AUDIO", "Welcome · Welcome screen · text", "Welcome screen", "text"],
    ["welcome", "welcome_tuning_the_little_sounds", "Welcome screen — Tuning the little sounds…", 60, "Tuning the little sounds…", "Welcome · Welcome screen · text", "Welcome screen", "text"],
    ["welcome", "welcome_you_can_change_your_sound", "Welcome screen — You can change your sound preference anytime. Press Esc to enter without ", 140, "You can change your sound preference anytime. Press Esc to enter without audio.", "Welcome · Welcome screen · text", "Welcome screen", "text"],
    ["navigation", "navigation_perivelle_studio_home_aria_label", "Top bar — Perivelle Studio home", 60, "Perivelle Studio home", "Navigation · Top bar · aria-label", "Top bar", "text"],
    ["navigation", "navigation_main_navigation_aria_label", "Top bar — Main navigation", 60, "Main navigation", "Navigation · Top bar · aria-label", "Top bar", "text"],
    ["navigation", "navigation_home", "Top bar — Home", 60, "Home", "Navigation · Top bar · text", "Top bar", "text"],
    ["navigation", "navigation_works", "Top bar — Works", 60, "Works", "Navigation · Top bar · text", "Top bar", "text"],
    ["navigation", "navigation_services", "Top bar — Services", 60, "Services", "Navigation · Top bar · text", "Top bar", "text"],
    ["navigation", "navigation_studio", "Top bar — Studio", 60, "Studio", "Navigation · Top bar · text", "Top bar", "text"],
    ["navigation", "navigation_faq", "Top bar — FAQ", 60, "FAQ", "Navigation · Top bar · text", "Top bar", "text"],
    ["navigation", "navigation_track_order", "Top bar — Track Order", 60, "Track Order", "Navigation · Top bar · text", "Top bar", "text"],
    ["navigation", "navigation_contact_us", "Top bar — CONTACT US", 60, "CONTACT US", "Navigation · Top bar · text", "Top bar", "text"],
    ["navigation", "navigation_commission", "Top bar — COMMISSION", 60, "COMMISSION", "Navigation · Top bar · text", "Top bar", "text"],
    ["navigation", "navigation_menu_aria_label", "Top bar — Menu", 60, "Menu", "Navigation · Top bar · aria-label", "Top bar", "text"],
    ["navigation", "navigation_commission_2", "Mobile menu — Commission", 60, "Commission", "Navigation · Mobile menu · text", "Mobile menu", "text"],
    ["navigation", "navigation_freebies", "Mobile menu — Freebies", 60, "Freebies", "Navigation · Mobile menu · text", "Mobile menu", "text"],
    ["navigation", "navigation_license", "Mobile menu — License", 60, "License", "Navigation · Mobile menu · text", "Mobile menu", "text"],
    ["navigation", "navigation_contact_options_aria_label", "Contact menu — Contact options", 60, "Contact options", "Navigation · Contact menu · aria-label", "Contact menu", "text"],
    ["navigation", "navigation_contact_details", "Contact menu — Contact details", 60, "Contact details", "Navigation · Contact menu · text", "Contact menu", "text"],
    ["navigation", "navigation_discord", "Contact menu — Discord", 60, "Discord", "Navigation · Contact menu · text", "Contact menu", "text"],
    ["navigation", "navigation_twitter_x", "Contact menu — Twitter / X", 60, "Twitter / X", "Navigation · Contact menu · text", "Contact menu", "text"],
    ["navigation", "navigation_vgen", "Contact menu — VGen", 60, "VGen", "Navigation · Contact menu · text", "Contact menu", "text"],
    ["navigation", "navigation_email", "Contact menu — Email", 60, "Email", "Navigation · Contact menu · text", "Contact menu", "text"],
    ["navigation", "navigation_contact_links_are_being_updated", "Contact menu — Contact links are being updated, please check back shortly.", 90, "Contact links are being updated, please check back shortly.", "Navigation · Contact menu · text", "Contact menu", "text"],
    ["home", "home_perivelle_mascot_asleep_in_headphones_alt", "Home — Perivelle mascot asleep in headphones", 60, "Perivelle mascot asleep in headphones", "Home · Home · alt", "Home", "text"],
    ["home", "home_movement_selected_works", "Selected — MOVEMENT · SELECTED WORKS", 60, "MOVEMENT · SELECTED WORKS", "Home · Selected · text", "Selected", "text"],
    ["home", "home_featured", "Selected — ★ FEATURED", 60, "★ FEATURED", "Home · Selected · text", "Selected", "text"],
    ["home", "home_previous_frame_aria_label", "Selected — Previous frame", 60, "Previous frame", "Home · Selected · aria-label", "Selected", "text"],
    ["home", "home_next_frame_aria_label", "Selected — Next frame", 60, "Next frame", "Home · Selected · aria-label", "Selected", "text"],
    ["home", "home_selected_works_storyboard_aria_label", "Selected — Selected works storyboard", 60, "Selected works storyboard", "Home · Selected · aria-label", "Selected", "text"],
    ["home", "home_full_catalogue_in_works", "Selected — Full catalogue in Works", 60, "Full catalogue in Works", "Home · Selected · text", "Selected", "text"],
    ["home", "home_movement_services_at_a_glance", "Services Glance — MOVEMENT · SERVICES AT A GLANCE", 60, "MOVEMENT · SERVICES AT A GLANCE", "Home · Services Glance · text", "Services Glance", "text"],
    ["home", "home_all_services_in_detail", "Services Glance — All services in detail", 60, "All services in detail", "Home · Services Glance · text", "Services Glance", "text"],
    ["home", "home_movement_questions", "Faq Preview — MOVEMENT · QUESTIONS", 60, "MOVEMENT · QUESTIONS", "Home · Faq Preview · text", "Faq Preview", "text"],
    ["home", "home_what_kind_of_projects_do", "Faq Preview — What kind of projects do you accept?", 60, "What kind of projects do you accept?", "Home · Faq Preview · text", "Faq Preview", "text"],
    ["home", "home_we_create_bgm_original_songs", "Faq Preview — We create BGM, original songs, sound alerts, stingers, jingles, audio editin", 220, "We create BGM, original songs, sound alerts, stingers, jingles, audio editing, and other custom audio for VTubers, streamers, and creators.", "Home · Faq Preview · text", "Faq Preview", "textarea"],
    ["home", "home_how_does_the_commission_process", "Faq Preview — How does the commission process work?", 60, "How does the commission process work?", "Home · Faq Preview · text", "Faq Preview", "text"],
    ["home", "home_send_us_your_brief_and", "Faq Preview — Send us your brief and references. We'll review the details, share a quotati", 220, "Send us your brief and references. We'll review the details, share a quotation, and begin production after confirmation.", "Home · Faq Preview · text", "Faq Preview", "textarea"],
    ["home", "home_can_i_request_a_custom", "Faq Preview — Can I request a custom package?", 60, "Can I request a custom package?", "Home · Faq Preview · text", "Faq Preview", "text"],
    ["home", "home_absolutely_tell_us_what_you", "Faq Preview — Absolutely. Tell us what you have in mind and we'll discuss a package that f", 140, "Absolutely. Tell us what you have in mind and we'll discuss a package that fits your project.", "Home · Faq Preview · text", "Faq Preview", "textarea"],
    ["home", "home_read_all_faqs", "Faq Preview — Read All FAQs", 60, "Read All FAQs", "Home · Faq Preview · text", "Faq Preview", "text"],
    ["works", "works_work_categories_aria_label", "Works — Work categories", 60, "Work categories", "Works · Works · aria-label", "Works", "text"],
    ["works", "works_categories", "Works — Categories", 60, "Categories", "Works · Works · text", "Works", "text"],
    ["works", "works_works_tracklist_aria_label", "Worksmain — Works tracklist", 60, "Works tracklist", "Works · Worksmain · aria-label", "Worksmain", "text"],
    ["works", "works_category_playlist", "Worksmain — Category playlist", 60, "Category playlist", "Works · Worksmain · text", "Worksmain", "text"],
    ["works", "works_all_works", "Worksmain — All Works", 60, "All Works", "Works · Worksmain · text", "Worksmain", "text"],
    ["works", "works_loading_the_catalogue", "Worksmain — Loading the catalogue…", 60, "Loading the catalogue…", "Works · Worksmain · text", "Worksmain", "text"],
    ["works", "works_play_category_aria_label", "Worksmain — Play category", 60, "Play category", "Works · Worksmain · aria-label", "Worksmain", "text"],
    ["works", "works_filter_by_producer_aria_label", "Worksmain — Filter by producer", 60, "Filter by producer", "Works · Worksmain · aria-label", "Worksmain", "text"],
    ["works", "works_producer", "Worksmain — Producer", 60, "Producer", "Works · Worksmain · text", "Worksmain", "text"],
    ["works", "works_works_in_selected_category_aria_label", "Worksmain — Works in selected category", 60, "Works in selected category", "Works · Worksmain · aria-label", "Worksmain", "text"],
    ["works", "works_title", "Worksmain — Title", 60, "Title", "Works · Worksmain · text", "Worksmain", "text"],
    ["works", "works_category", "Worksmain — Category", 60, "Category", "Works · Worksmain · text", "Worksmain", "text"],
    ["works", "works_duration_aria_label", "Worksmain — Duration", 60, "Duration", "Works · Worksmain · aria-label", "Worksmain", "text"],
    ["works", "works_no_works_yet", "Worksmain — No works yet", 60, "No works yet", "Works · Worksmain · text", "Worksmain", "text"],
    ["works", "works_no_published_works_yet_categories", "Worksmain — No published works yet. Categories appear here once they have works.", 140, "No published works yet. Categories appear here once they have works.", "Works · Worksmain · text", "Worksmain", "text"],
    ["services", "services_zero_guesswork", "Services — Zero guesswork.", 60, "Zero guesswork.", "Services · Services · text", "Services", "text"],
    ["services", "services_send_your_brief_references", "Services — Send your brief & references", 60, "Send your brief & references", "Services · Services · text", "Services", "text"],
    ["services", "services_share_your_concept_intended_use", "Services — Share your concept, intended use, mood, and references.", 90, "Share your concept, intended use, mood, and references.", "Services · Services · text", "Services", "text"],
    ["services", "services_approval_demo_sketch", "Services — Approval demo / sketch", 60, "Approval demo / sketch", "Services · Services · text", "Services", "text"],
    ["services", "services_approve_the_musical_direction_before", "Services — Approve the musical direction before full production begins.", 90, "Approve the musical direction before full production begins.", "Services · Services · text", "Services", "text"],
    ["services", "services_production_revisions", "Services — Production & revisions", 60, "Production & revisions", "Services · Services · text", "Services", "text"],
    ["services", "services_production_and_revisions_are_completed", "Services — Production and revisions are completed according to the scope stated in your qu", 140, "Production and revisions are completed according to the scope stated in your quotation.", "Services · Services · text", "Services", "text"],
    ["services", "services_delivery_master", "Services — Delivery master", 60, "Delivery master", "Services · Services · text", "Services", "text"],
    ["services", "services_final_wav_files_loops_that", "Services — Final WAV files, loops that repeat without a gap where applicable, and stems ac", 220, "Final WAV files, loops that repeat without a gap where applicable, and stems according to your package.", "Services · Services · text", "Services", "textarea"],
    ["commission", "commission_how_to_order", "Commission — HOW TO ORDER", 60, "HOW TO ORDER", "Commission · Commission · text", "Commission", "text"],
    ["commission", "commission_delivery", "Commission — delivery.", 60, "delivery.", "Commission · Commission · text", "Commission", "text"],
    ["commission", "commission_send_your_brief", "Commission — Send your brief", 60, "Send your brief", "Commission · Commission · text", "Commission", "text"],
    ["commission", "commission_share_your_project_sound_direction", "Commission — Share your project, sound direction, references, and preferred deadline using", 140, "Share your project, sound direction, references, and preferred deadline using the form.", "Commission · Commission · text", "Commission", "text"],
    ["commission", "commission_review_quotation", "Commission — Review & quotation", 60, "Review & quotation", "Commission · Commission · text", "Commission", "text"],
    ["commission", "commission_we_review_your_request_and", "Commission — We review your request and contact you on Discord with availability, pricing,", 220, "We review your request and contact you on Discord with availability, pricing, timeline, deliverables, and revision terms.", "Commission · Commission · text", "Commission", "textarea"],
    ["commission", "commission_confirm_pay", "Commission — Confirm & pay", 60, "Confirm & pay", "Commission · Commission · text", "Commission", "text"],
    ["commission", "commission_once_you_approve_the_quotation", "Commission — Once you approve the quotation and terms, full payment is made before product", 220, "Once you approve the quotation and terms, full payment is made before production begins. Your slot is confirmed after payment.", "Commission · Commission · text", "Commission", "textarea"],
    ["commission", "commission_production_delivery", "Commission — Production & delivery", 60, "Production & delivery", "Commission · Commission · text", "Commission", "text"],
    ["commission", "commission_we_create_your_music_share", "Commission — We create your music, share previews at the agreed stages, complete the revis", 220, "We create your music, share previews at the agreed stages, complete the revisions stated in your quotation, and deliver the final files.", "Commission · Commission · text", "Commission", "textarea"],
    ["commission", "commission_start_your_commission", "Commission — Start your commission", 60, "Start your commission", "Commission · Commission · text", "Commission", "text"],
    ["commission", "commission_one_short_form_is_all", "Commission — One short form is all it takes. Fill in your brief, and the session starts.", 140, "One short form is all it takes. Fill in your brief, and the session starts.", "Commission · Commission · text", "Commission", "text"],
    ["commission", "commission_open_the_commission_form", "Commission — Open the commission form", 60, "Open the commission form", "Commission · Commission · text", "Commission", "text"],
    ["commission", "commission_or_use_the_commission_button", "Commission — Or use the COMMISSION button in the top bar, it opens the same form.", 140, "Or use the COMMISSION button in the top bar, it opens the same form.", "Commission · Commission · text", "Commission", "text"],
    ["commission", "commission_a_question_before_you_order", "Commission — A QUESTION BEFORE YOU ORDER?", 60, "A QUESTION BEFORE YOU ORDER?", "Commission · Commission · text", "Commission", "text"],
    ["commission", "commission_not_sure_what_your_project", "Commission — Not sure what your project needs?", 60, "Not sure what your project needs?", "Commission · Commission · text", "Commission", "text"],
    ["commission", "commission_talk_to_us_first", "Commission — Talk to us first", 60, "Talk to us first", "Commission · Commission · text", "Commission", "text"],
    ["track", "track_your_request_id", "Track — YOUR REQUEST ID", 60, "YOUR REQUEST ID", "Track · Track · text", "Track", "text"],
    ["track", "track_261118_instrumental_cover_perivelle_placeholder", "Track — 261118 - Instrumental Cover - Perivelle", 60, "261118 - Instrumental Cover - Perivelle", "Track · Track · placeholder", "Track", "text"],
    ["track", "track_track_request", "Track — Track request", 60, "Track request", "Track · Track · text", "Track", "text"],
    ["track", "track_example_261118_instrumental_cover_perivell", "Track — Example: 261118 - Instrumental Cover - Perivelle. Older Request IDs are still supp", 140, "Example: 261118 - Instrumental Cover - Perivelle. Older Request IDs are still supported.", "Track · Track · text", "Track", "text"],
    ["track", "track_request_overview", "Track — REQUEST OVERVIEW", 60, "REQUEST OVERVIEW", "Track · Track · text", "Track", "text"],
    ["track", "track_submitted", "Track — SUBMITTED", 60, "SUBMITTED", "Track · Track · text", "Track", "text"],
    ["track", "track_quoted_price", "Track — QUOTED PRICE", 60, "QUOTED PRICE", "Track · Track · text", "Track", "text"],
    ["track", "track_last_updated", "Track — LAST UPDATED", 60, "LAST UPDATED", "Track · Track · text", "Track", "text"],
    ["track", "track_production_journey", "Track — PRODUCTION JOURNEY", 60, "PRODUCTION JOURNEY", "Track · Track · text", "Track", "text"],
    ["track", "track_production_updates", "Trackproductionupdates — PRODUCTION UPDATES", 60, "PRODUCTION UPDATES", "Track · Trackproductionupdates · text", "Trackproductionupdates", "text"],
    ["track", "track_need_help_with_your_request", "Track — Need help with your request?", 60, "Need help with your request?", "Track · Track · text", "Track", "text"],
    ["track", "track_if_you_have_questions_about", "Track — If you have questions about your quotation or commission, contact the Perivelle te", 220, "If you have questions about your quotation or commission, contact the Perivelle team on Discord and include your Request ID.", "Track · Track · text", "Track", "textarea"],
    ["freebies", "freebies_free_drops", "Freebies — FREE DROPS", 60, "FREE DROPS", "Freebies · Freebies · text", "Freebies", "text"],
    ["freebies", "freebies_filter_freebies_by_category_aria_label", "Freebies — Filter freebies by category", 60, "Filter freebies by category", "Freebies · Freebies · aria-label", "Freebies", "text"],
    ["freebies", "freebies_bars_are_a_seeded_motif", "Freebies — Bars are a seeded motif until a track is played, then real peaks are decoded fr", 220, "Bars are a seeded motif until a track is played, then real peaks are decoded from its preview when the file allows it.", "Freebies · Freebies · text", "Freebies", "textarea"],
    ["faq", "faq_questions_before_the_session", "Faq — QUESTIONS · BEFORE THE SESSION", 60, "QUESTIONS · BEFORE THE SESSION", "Faq · Faq · text", "Faq", "text"],
    ["faq", "faq_topics", "Faq — TOPICS", 60, "TOPICS", "Faq · Faq · text", "Faq", "text"],
    ["faq", "faq_faq_topics_aria_label", "Faq — FAQ topics", 60, "FAQ topics", "Faq · Faq · aria-label", "Faq", "text"],
    ["faq", "faq_getting_started", "Faq — Getting started", 60, "Getting started", "Faq · Faq · text", "Faq", "text"],
    ["faq", "faq_quote_timeline", "Faq — Quote & timeline", 60, "Quote & timeline", "Faq · Faq · text", "Faq", "text"],
    ["faq", "faq_production_delivery", "Faq — Production & delivery", 60, "Production & delivery", "Faq · Faq · text", "Faq", "text"],
    ["faq", "faq_rights_support", "Faq — Rights & support", 60, "Rights & support", "Faq · Faq · text", "Faq", "text"],
    ["faq", "faq_still_unsure", "Faq — Still unsure?", 60, "Still unsure?", "Faq · Faq · text", "Faq", "text"],
    ["faq", "faq_search_questions_aria_label", "Faq — Search questions", 60, "Search questions", "Faq · Faq · aria-label", "Faq", "text"],
    ["faq", "faq_search_questions_placeholder", "Faq — Search questions…", 60, "Search questions…", "Faq · Faq · placeholder", "Faq", "text"],
    ["faq", "faq_clear_search_aria_label", "Faq — Clear search", 60, "Clear search", "Faq · Faq · aria-label", "Faq", "text"],
    ["faq", "faq_expand_all", "Faq — Expand all", 60, "Expand all", "Faq · Faq · text", "Faq", "text"],
    ["faq", "faq_collapse_all", "Faq — Collapse all", 60, "Collapse all", "Faq · Faq · text", "Faq", "text"],
    ["faq", "faq_projects_briefs_packages", "Faq Start Group — Projects, briefs, packages", 60, "Projects, briefs, packages", "Faq · Faq Start Group · text", "Faq Start Group", "text"],
    ["faq", "faq_what_kind_of_projects_do", "Faq Start Group — What kind of projects do you accept?", 60, "What kind of projects do you accept?", "Faq · Faq Start Group · text", "Faq Start Group", "text"],
    ["faq", "faq_custom_bgm_original_songs_instrumental", "Faq Start Group — Custom BGM, original songs, instrumental covers, sound alerts, stingers,", 360, "Custom BGM, original songs, instrumental covers, sound alerts, stingers, lore or cinematic music, debut bundles, and other custom audio for VTubers, streamers, and creators.", "Faq · Faq Start Group · text", "Faq Start Group", "textarea"],
    ["faq", "faq_how_does_the_commission_process", "Faq Start Group — How does the commission process work?", 60, "How does the commission process work?", "Faq · Faq Start Group · text", "Faq Start Group", "text"],
    ["faq", "faq_send_your_brief_and_references", "Faq Start Group — Send your brief and references through the commission form. We review th", 360, "Send your brief and references through the commission form. We review the request, discuss the details with you on Discord, and prepare a personal quotation. Submitting a request is free and does not commit you to an order.", "Faq · Faq Start Group · text", "Faq Start Group", "textarea"],
    ["faq", "faq_what_should_i_include_in", "Faq Start Group — What should I include in my brief?", 60, "What should I include in my brief?", "Faq · Faq Start Group · text", "Faq Start Group", "text"],
    ["faq", "faq_your_concept_intended_use_mood", "Faq Start Group — Your concept, intended use, mood, references, preferred deadline, and an", 360, "Your concept, intended use, mood, references, preferred deadline, and anything the sound must match, such as a character, scene, or existing stream identity. Optional details can be clarified together on Discord.", "Faq · Faq Start Group · text", "Faq Start Group", "textarea"],
    ["faq", "faq_can_i_request_a_custom", "Faq Start Group — Can I request a custom package?", 60, "Can I request a custom package?", "Faq · Faq Start Group · text", "Faq Start Group", "text"],
    ["faq", "faq_yes_describe_the_combination_you", "Faq Start Group — Yes. Describe the combination you need in the commission form and we wil", 360, "Yes. Describe the combination you need in the commission form and we will quote it as a custom package, with the deliverables and scope stated before you confirm.", "Faq · Faq Start Group · text", "Faq Start Group", "textarea"],
    ["faq", "faq_payment_delivery_rush", "Faq Quote Group — Payment, delivery, rush", 60, "Payment, delivery, rush", "Faq · Faq Quote Group · text", "Faq Quote Group", "text"],
    ["faq", "faq_how_do_i_buy_and", "Faq Quote Group — How do I buy, and when do I pay?", 60, "How do I buy, and when do I pay?", "Faq · Faq Quote Group · text", "Faq Quote Group", "text"],
    ["faq", "faq_after_you_approve_the_quotation", "Faq Quote Group — After you approve the quotation and terms, full payment is made before p", 360, "After you approve the quotation and terms, full payment is made before production begins. Your slot is confirmed after payment. The quotation states the price, timeline, deliverables, and revision terms for your project.", "Faq · Faq Quote Group · text", "Faq Quote Group", "textarea"],
    ["faq", "faq_how_long_does_a_commission", "Faq Quote Group — How long does a commission take?", 60, "How long does a commission take?", "Faq · Faq Quote Group · text", "Faq Quote Group", "text"],
    ["faq", "faq_it_depends_on_the_service", "Faq Quote Group — It depends on the service and scope. Current service estimates are shown", 360, "It depends on the service and scope. Current service estimates are shown on the Services page; several services are estimated at 14 days, while Lore / Cinematic Music is estimated at 21 days. Your quotation confirms the timeline before production begins.", "Faq · Faq Quote Group · text", "Faq Quote Group", "textarea"],
    ["faq", "faq_can_i_request_a_rush", "Faq Quote Group — Can I request a rush order?", 60, "Can I request a rush order?", "Faq · Faq Quote Group · text", "Faq Quote Group", "text"],
    ["faq", "faq_ask_when_you_send_your", "Faq Quote Group — Ask when you send your brief and include your deadline. Rush work may in", 220, "Ask when you send your brief and include your deadline. Rush work may incur an extra fee, agreed in advance and stated in your quotation.", "Faq · Faq Quote Group · text", "Faq Quote Group", "textarea"],
    ["faq", "faq_previews_revisions_files", "Faq Production Group — Previews, revisions, files", 60, "Previews, revisions, files", "Faq · Faq Production Group · text", "Faq Production Group", "text"],
    ["faq", "faq_will_i_hear_previews_during", "Faq Production Group — Will I hear previews during production?", 60, "Will I hear previews during production?", "Faq · Faq Production Group · text", "Faq Production Group", "text"],
    ["faq", "faq_yes_we_share_previews_at", "Faq Production Group — Yes. We share previews at the stages agreed for your project, start", 220, "Yes. We share previews at the stages agreed for your project, starting with approval of the musical direction before full production where that stage applies.", "Faq · Faq Production Group · text", "Faq Production Group", "textarea"],
    ["faq", "faq_how_many_revisions_are_included", "Faq Production Group — How many revisions are included?", 60, "How many revisions are included?", "Faq · Faq Production Group · text", "Faq Production Group", "text"],
    ["faq", "faq_two_minor_revisions_after_demo", "Faq Production Group — Two minor revisions after demo approval are included under the lice", 360, "Two minor revisions after demo approval are included under the licensing terms. Major concept changes and out-of-scope revisions may incur extra fees agreed in advance; your quotation confirms the revision scope.", "Faq · Faq Production Group · text", "Faq Production Group", "textarea"],
    ["faq", "faq_what_files_will_i_receive", "Faq Production Group — What files will I receive?", 60, "What files will I receive?", "Faq · Faq Production Group · text", "Faq Production Group", "text"],
    ["faq", "faq_final_masters_are_delivered_as", "Faq Production Group — Final masters are delivered as 24-bit WAV files, with MP3 versions ", 360, "Final masters are delivered as 24-bit WAV files, with MP3 versions where listed for the service. BGM is exported as a loop that repeats without a gap where applicable. Stems are included according to your package or available as an add-on.", "Faq · Faq Production Group · text", "Faq Production Group", "textarea"],
    ["faq", "faq_how_do_i_track_my", "Faq Production Group — How do I track my commission?", 60, "How do I track my commission?", "Faq · Faq Production Group · text", "Faq Production Group", "text"],
    ["faq", "faq_track_order", "Faq Production Group — Track Order", 60, "Track Order", "Faq · Faq Production Group · text", "Faq Production Group", "text"],
    ["faq", "faq_license_tracking_contact", "Faq Rights Group — License, tracking, contact", 60, "License, tracking, contact", "Faq · Faq Rights Group · text", "Faq Rights Group", "text"],
    ["faq", "faq_can_i_monetize_content_using", "Faq Rights Group — Can I monetize content using the music?", 60, "Can I monetize content using the music?", "Faq · Faq Rights Group · text", "Faq Rights Group", "text"],
    ["faq", "faq_usage_rights_licensing", "Faq Rights Group — Usage rights & licensing", 60, "Usage rights & licensing", "Faq · Faq Rights Group · text", "Faq Rights Group", "text"],
    ["faq", "faq_can_i_hear_examples_before", "Faq Rights Group — Can I hear examples before ordering?", 60, "Can I hear examples before ordering?", "Faq · Faq Rights Group · text", "Faq Rights Group", "text"],
    ["faq", "faq_works", "Faq Rights Group — Works", 60, "Works", "Faq · Faq Rights Group · text", "Faq Rights Group", "text"],
    ["faq", "faq_what_if_i_am_not", "Faq Rights Group — What if I am not sure what I need?", 60, "What if I am not sure what I need?", "Faq · Faq Rights Group · text", "Faq Rights Group", "text"],
    ["faq", "faq_message_us_on_discord_first", "Faq Rights Group — Message us on Discord first through Contact Us. Tell us about your proj", 360, "Message us on Discord first through Contact Us. Tell us about your project and we will help you choose the right direction before you submit a commission request.", "Faq · Faq Rights Group · text", "Faq Rights Group", "textarea"],
    ["faq", "faq_no_matching_questions", "Faq — No matching questions.", 60, "No matching questions.", "Faq · Faq · text", "Faq", "text"],
    ["faq", "faq_still_deciding", "Faq — Still deciding?", 60, "Still deciding?", "Faq · Faq · text", "Faq", "text"],
    ["faq", "faq_send_the_brief_we_will", "Faq — Send the brief. We will review it and quote the exact scope before you commit.", 140, "Send the brief. We will review it and quote the exact scope before you commit.", "Faq · Faq · text", "Faq", "text"],
    ["faq", "faq_start_a_commission", "Faq — Start a commission", 60, "Start a commission", "Faq · Faq · text", "Faq", "text"],
    ["license", "license_included_by_default", "License — INCLUDED BY DEFAULT", 60, "INCLUDED BY DEFAULT", "License · License · text", "License", "text"],
    ["license", "license_commercial_content_exclusive_use", "License — Commercial: Content · Exclusive-use", 60, "Commercial: Content · Exclusive-use", "License · License · text", "License", "text"],
    ["license", "license_unless_your_quotation_says_otherwise", "License — Unless your quotation says otherwise, commissions include worldwide, perpetual C", 600, "Unless your quotation says otherwise, commissions include worldwide, perpetual Commercial: Content use with exclusive use for the named persona and channels. Use it in your own monetized streams, VODs, clips, videos, social posts, podcasts, and channel promotion. Copyright remains with Perivelle Studio; exclusive use is not a buyout.", "License · License · text", "License", "textarea"],
    ["license", "license_quoted_separately", "License — QUOTED SEPARATELY", 60, "QUOTED SEPARATELY", "License · License · text", "License", "text"],
    ["license", "license_expanded_rights_buyout", "License — Expanded rights & buyout", 60, "Expanded rights & buyout", "License · License · text", "License", "text"],
    ["license", "license_standalone_music_platform_release_merchand", "License — Standalone music-platform release, merchandise, games, apps, films, third-party ", 600, "Standalone music-platform release, merchandise, games, apps, films, third-party advertising, agency or multi-talent use, resale, sublicensing, transfer, raw-audio redistribution, AI training, and voice cloning are not included unless your quotation adds them. Full buyout is quoted separately.", "License · License · text", "License", "textarea"],
    ["license", "license_monetization_content_id", "License — Monetization & Content ID", 60, "Monetization & Content ID", "License · License · text", "License", "text"],
    ["license", "license_your_included_license_covers_monetized", "License — Your included license covers monetized content on your own channels. We do not r", 600, "Your included license covers monetized content on your own channels. We do not register commissions or freebies in Content ID unless your quotation says otherwise, and you should not register them either. For covers, we license only our new arrangement and recording; the original song remains with its owners, so publisher clearance and platform claims are not included or guaranteed.", "License · License · text", "License", "textarea"],
    ["license", "license_file_specifications_deliverables", "License — File specifications & deliverables", 60, "File specifications & deliverables", "License · License · text", "License", "text"],
    ["license", "license_final_files_are_normally_24", "License — Final files are normally 24-bit/48 kHz WAV and 320 kbps MP3. BGM loops repeat wi", 360, "Final files are normally 24-bit/48 kHz WAV and 320 kbps MP3. BGM loops repeat without a gap. Stems, MIDI, project files, alternate versions, lyrics, and vocals are included only when your package or quotation says so.", "License · License · text", "License", "textarea"],
    ["license", "license_revisions_rush_orders", "License — Revisions & Rush Orders", 60, "Revisions & Rush Orders", "License · License · text", "License", "text"],
    ["license", "license_minor_revision_rounds_follow_your", "License — Minor revision rounds follow your service package: BGM, lore, OG song, and cover", 600, "Minor revision rounds follow your service package: BGM, lore, OG song, and cover include 2 rounds; alerts include 1 round for the pack; the debut bundle includes 1 round per component group. Major changes and extra rounds are quoted first. Rush delivery is normally +50%, subject to availability and written agreement.", "License · License · text", "License", "textarea"],
    ["license", "license_terms_of_service", "License — Terms of Service", 60, "Terms of Service", "License · License · text", "License", "text"],
    ["navigation", "navigation_discover_free_audio_downloads_aria_label", "Navigation text — Discover free audio downloads", 60, "Discover free audio downloads", "Navigation · Navigation text · aria-label", "Navigation text", "text"],
    ["navigation", "navigation_free_audio_drops", "Navigation text — FREE AUDIO DROPS", 60, "FREE AUDIO DROPS", "Navigation · Navigation text · text", "Navigation text", "text"],
    ["footer", "footer_explore", "Footer links & text — EXPLORE", 60, "EXPLORE", "Footer · Footer links & text · text", "Footer links & text", "text"],
    ["footer", "footer_home", "Footer links & text — Home", 60, "Home", "Footer · Footer links & text · text", "Footer links & text", "text"],
    ["footer", "footer_works", "Footer links & text — Works", 60, "Works", "Footer · Footer links & text · text", "Footer links & text", "text"],
    ["footer", "footer_services", "Footer links & text — Services", 60, "Services", "Footer · Footer links & text · text", "Footer links & text", "text"],
    ["footer", "footer_studio", "Footer links & text — Studio", 60, "Studio", "Footer · Footer links & text · text", "Footer links & text", "text"],
    ["footer", "footer_commission", "Footer links & text — Commission", 60, "Commission", "Footer · Footer links & text · text", "Footer links & text", "text"],
    ["footer", "footer_track_order", "Footer links & text — Track Order", 60, "Track Order", "Footer · Footer links & text · text", "Footer links & text", "text"],
    ["footer", "footer_more", "Footer links & text — MORE", 60, "MORE", "Footer · Footer links & text · text", "Footer links & text", "text"],
    ["footer", "footer_faq", "Footer links & text — FAQ", 60, "FAQ", "Footer · Footer links & text · text", "Footer links & text", "text"],
    ["footer", "footer_license", "Footer links & text — License", 60, "License", "Footer · Footer links & text · text", "Footer links & text", "text"],
    ["footer", "footer_services_2", "Footer links & text — SERVICES", 60, "SERVICES", "Footer · Footer links & text · text", "Footer links & text", "text"],
    ["footer", "footer_custom_bgm_loop", "Footer links & text — Custom BGM Loop", 60, "Custom BGM Loop", "Footer · Footer links & text · text", "Footer links & text", "text"],
    ["footer", "footer_sound_alerts_stinger", "Footer links & text — Sound Alerts & Stinger", 60, "Sound Alerts & Stinger", "Footer · Footer links & text · text", "Footer links & text", "text"],
    ["footer", "footer_lore_cinematic_music", "Footer links & text — Lore / Cinematic Music", 60, "Lore / Cinematic Music", "Footer · Footer links & text · text", "Footer links & text", "text"],
    ["footer", "footer_og_song_instrumental", "Footer links & text — OG Song Instrumental", 60, "OG Song Instrumental", "Footer · Footer links & text · text", "Footer links & text", "text"],
    ["footer", "footer_instrumental_cover_remake", "Footer links & text — Instrumental Cover Remake", 60, "Instrumental Cover Remake", "Footer · Footer links & text · text", "Footer links & text", "text"],
    ["footer", "footer_vtuber_debut_bundle", "Footer links & text — VTuber Debut Bundle", 60, "VTuber Debut Bundle", "Footer · Footer links & text · text", "Footer links & text", "text"],
    ["footer", "footer_company", "Footer links & text — COMPANY", 60, "COMPANY", "Footer · Footer links & text · text", "Footer links & text", "text"],
    ["footer", "footer_contact", "Footer links & text — Contact", 60, "Contact", "Footer · Footer links & text · text", "Footer links & text", "text"],
    ["footer", "footer_terms_of_service", "Footer links & text — Terms of Service", 60, "Terms of Service", "Footer · Footer links & text · text", "Footer links & text", "text"],
    ["footer", "footer_privacy_licensing", "Footer links & text — Privacy & Licensing", 60, "Privacy & Licensing", "Footer · Footer links & text · text", "Footer links & text", "text"],
    ["footer", "footer_back_to_top_aria_label", "Footer links & text — Back to top", 60, "Back to top", "Footer · Footer links & text · aria-label", "Footer links & text", "text"],
    ["navigation", "navigation_close_commission_form_aria_label", "Top bar — Close commission form", 60, "Close commission form", "Navigation · Top bar · aria-label", "Top bar", "text"],
    ["commission", "commission_tell_us_about_your_project", "Commission form — Tell us about your project.", 60, "Tell us about your project.", "Commission · Commission form · text", "Commission form", "text"],
    ["commission", "commission_name_stage_name", "Commission form — Name / stage name *", 60, "Name / stage name *", "Commission · Commission form · text", "Commission form", "text"],
    ["commission", "commission_your_name_placeholder", "Commission form — Your name", 60, "Your name", "Commission · Commission form · placeholder", "Commission form", "text"],
    ["commission", "commission_discord_username", "Commission form — Discord username *", 60, "Discord username *", "Commission · Commission form · text", "Commission form", "text"],
    ["commission", "commission_discord_username_placeholder", "Commission form — Discord username", 60, "Discord username", "Commission · Commission form · placeholder", "Commission form", "text"],
    ["commission", "commission_service_type", "Commission form — Service type *", 60, "Service type *", "Commission · Commission form · text", "Commission form", "text"],
    ["commission", "commission_choose_a_service", "Commission form — Choose a service", 60, "Choose a service", "Commission · Commission form · text", "Commission form", "text"],
    ["commission", "commission_custom_bgm_loop", "Commission form — Custom BGM Loop", 60, "Custom BGM Loop", "Commission · Commission form · text", "Commission form", "text"],
    ["commission", "commission_sound_alerts_stinger", "Commission form — Sound Alerts & Stinger", 60, "Sound Alerts & Stinger", "Commission · Commission form · text", "Commission form", "text"],
    ["commission", "commission_lore_cinematic_music", "Commission form — Lore / Cinematic Music", 60, "Lore / Cinematic Music", "Commission · Commission form · text", "Commission form", "text"],
    ["commission", "commission_og_song_instrumental", "Commission form — OG Song Instrumental", 60, "OG Song Instrumental", "Commission · Commission form · text", "Commission form", "text"],
    ["commission", "commission_instrumental_cover_remake", "Commission form — Instrumental Cover Remake", 60, "Instrumental Cover Remake", "Commission · Commission form · text", "Commission form", "text"],
    ["commission", "commission_vtuber_debut_bundle", "Commission form — VTuber Debut Bundle", 60, "VTuber Debut Bundle", "Commission · Commission form · text", "Commission form", "text"],
    ["commission", "commission_other_custom_audio", "Commission form — Other custom audio", 60, "Other custom audio", "Commission · Commission form · text", "Commission form", "text"],
    ["commission", "commission_usage_license", "Commission form — Usage / license *", 60, "Usage / license *", "Commission · Commission form · text", "Commission form", "text"],
    ["commission", "commission_choose_license", "Commission form — Choose license", 60, "Choose license", "Commission · Commission form · text", "Commission form", "text"],
    ["commission", "commission_commercial_content_exclusive_use_default", "Commission form — Commercial: Content — Exclusive-use (default)", 90, "Commercial: Content — Exclusive-use (default)", "Commission · Commission form · text", "Commission form", "text"],
    ["commission", "commission_commercial_content_non_exclusive_quotation", "Commission form — Commercial: Content — Non-exclusive (quotation required)", 90, "Commercial: Content — Non-exclusive (quotation required)", "Commission · Commission form · text", "Commission form", "text"],
    ["commission", "commission_commercial_merchandising_quotation_require", "Commission form — Commercial: Merchandising (quotation required)", 90, "Commercial: Merchandising (quotation required)", "Commission · Commission form · text", "Commission form", "text"],
    ["commission", "commission_standalone_platform_release_quotation_requ", "Commission form — Standalone platform release (quotation required)", 90, "Standalone platform release (quotation required)", "Commission · Commission form · text", "Commission form", "text"],
    ["commission", "commission_full_buyout_quotation_required", "Commission form — Full buyout (quotation required)", 60, "Full buyout (quotation required)", "Commission · Commission form · text", "Commission form", "text"],
    ["commission", "commission_not_sure_please_advise", "Commission form — Not sure, please advise", 60, "Not sure, please advise", "Commission · Commission form · text", "Commission form", "text"],
    ["commission", "commission_genre_mood_bpm", "Commission form — Genre / mood / BPM", 60, "Genre / mood / BPM", "Commission · Commission form · text", "Commission form", "text"],
    ["commission", "commission_dreamy_pop_92_bpm_placeholder", "Commission form — Dreamy pop, 92 BPM", 60, "Dreamy pop, 92 BPM", "Commission · Commission form · placeholder", "Commission form", "text"],
    ["commission", "commission_duration_deliverables", "Commission form — Duration / deliverables", 60, "Duration / deliverables", "Commission · Commission form · text", "Commission form", "text"],
    ["commission", "commission_1_min_loop_wav_placeholder", "Commission form — 1-min loop, WAV", 60, "1-min loop, WAV", "Commission · Commission form · placeholder", "Commission form", "text"],
    ["commission", "commission_project_concept_creative_direction", "Commission form — Project concept & creative direction *", 60, "Project concept & creative direction *", "Commission · Commission form · text", "Commission form", "text"],
    ["commission", "commission_your_concept_mood_and_references_placeholder", "Commission form — Your concept, mood, and references...", 60, "Your concept, mood, and references...", "Commission · Commission form · placeholder", "Commission form", "text"],
    ["commission", "commission_more_detail_helps_us_understand", "Commission form — More detail helps us understand your vision.", 90, "More detail helps us understand your vision.", "Commission · Commission form · text", "Commission form", "text"],
    ["commission", "commission_references_optional", "Commission form — References (optional)", 60, "References (optional)", "Commission · Commission form · text", "Commission form", "text"],
    ["commission", "commission_links_you_like_and_what_placeholder", "Commission form — Links you like, and what you like about them", 90, "Links you like, and what you like about them", "Commission · Commission form · placeholder", "Commission form", "text"],
    ["commission", "commission_preferred_deadline", "Commission form — Preferred deadline", 60, "Preferred deadline", "Commission · Commission form · text", "Commission form", "text"],
    ["commission", "commission_budget_range_usd_optional", "Commission form — Budget range (USD, optional)", 60, "Budget range (USD, optional)", "Commission · Commission form · text", "Commission form", "text"],
    ["commission", "commission_additional_notes_optional", "Commission form — Additional notes (optional)", 60, "Additional notes (optional)", "Commission · Commission form · text", "Commission form", "text"],
    ["commission", "commission_anything_else_we_should_know_placeholder", "Commission form — Anything else we should know?", 60, "Anything else we should know?", "Commission · Commission form · placeholder", "Commission form", "text"],
    ["commission", "commission_send_commission_request", "Commission form — Send commission request", 60, "Send commission request", "Commission · Commission form · text", "Commission form", "text"],
    ["commission", "commission_your_brief_will_be_sent", "Commission form — Your brief will be sent securely to the Perivelle commission inbox. No p", 360, "Your brief will be sent securely to the Perivelle commission inbox. No payment is required to submit a request. Your Request ID follows the format YYMMDD-Type-Name.", "Commission · Commission form · text", "Commission form", "textarea"],
    ["commission", "commission_commission_request_received", "Commission success — COMMISSION REQUEST RECEIVED", 60, "COMMISSION REQUEST RECEIVED", "Commission · Commission success · text", "Commission success", "text"],
    ["commission", "commission_your_request_is_on_its", "Commission success — Your request is on its way!", 60, "Your request is on its way!", "Commission · Commission success · text", "Commission success", "text"],
    ["commission", "commission_thank_you_for_choosing_perivelle", "Commission success — Thank you for choosing Perivelle. We’ve received your brief and will ", 220, "Thank you for choosing Perivelle. We’ve received your brief and will contact you on Discord after reviewing it.", "Commission · Commission success · text", "Commission success", "textarea"],
    ["commission", "commission_your_request_id", "Commission success — YOUR REQUEST ID", 60, "YOUR REQUEST ID", "Commission · Commission success · text", "Commission success", "text"],
    ["commission", "commission_copy_id", "Commission success — Copy ID", 60, "Copy ID", "Commission · Commission success · text", "Commission success", "text"],
    ["commission", "commission_awaiting_review", "Commission success — Awaiting Review", 60, "Awaiting Review", "Commission · Commission success · text", "Commission success", "text"],
    ["commission", "commission_keep_your_request_id_for", "Commission success — Keep your Request ID for follow-ups. You can use it anytime on the Tr", 140, "Keep your Request ID for follow-ups. You can use it anytime on the Track page.", "Commission · Commission success · text", "Commission success", "text"],
    ["commission", "commission_lovely_thank_you", "Commission success — Lovely, thank you ✧", 60, "Lovely, thank you ✧", "Commission · Commission success · text", "Commission success", "text"],
    ["player", "player_perivelle_audio_player_aria_label", "Audio player — Perivelle audio player", 60, "Perivelle audio player", "Player · Audio player · aria-label", "Audio player", "text"],
    ["player", "player_expand_audio_player_aria_label", "Audio player — Expand audio player", 60, "Expand audio player", "Player · Audio player · aria-label", "Audio player", "text"],
    ["player", "player_no_bgm_yet", "Audio player — No BGM yet", 60, "No BGM yet", "Player · Audio player · text", "Audio player", "text"],
    ["player", "player_perivelle_studio_original_audio", "Audio player — Perivelle Studio · ORIGINAL AUDIO", 60, "Perivelle Studio · ORIGINAL AUDIO", "Player · Audio player · text", "Audio player", "text"],
    ["player", "player_previous_track_aria_label", "Audio player — Previous track", 60, "Previous track", "Player · Audio player · aria-label", "Audio player", "text"],
    ["player", "player_play_audio_aria_label", "Audio player — Play audio", 60, "Play audio", "Player · Audio player · aria-label", "Audio player", "text"],
    ["player", "player_next_track_aria_label", "Audio player — Next track", 60, "Next track", "Player · Audio player · aria-label", "Audio player", "text"],
    ["player", "player_audio_slot_no_bgm_uploaded", "Audio player — AUDIO SLOT · No BGM uploaded yet", 60, "AUDIO SLOT · No BGM uploaded yet", "Player · Audio player · text", "Audio player", "text"],
    ["player", "player_audio_progress_aria_label", "Audio player — Audio progress", 60, "Audio progress", "Player · Audio player · aria-label", "Audio player", "text"],
    ["player", "player_mute_audio_aria_label", "Audio player — Mute audio", 60, "Mute audio", "Player · Audio player · aria-label", "Audio player", "text"],
    ["player", "player_volume_aria_label", "Audio player — Volume", 60, "Volume", "Player · Audio player · aria-label", "Audio player", "text"],
    ["faq", "faq_track_answer_before", "FAQ track answer before link", 220, "Keep the Request ID from your confirmation message and enter it on the", "FAQ · Questions & answers · text", "Questions & answers", "textarea"],
    ["faq", "faq_track_answer_after", "FAQ track answer after link", 220, "page to see the latest progress. Include the same ID if you contact us about the request.", "FAQ · Questions & answers · text", "Questions & answers", "textarea"],
    ["faq", "faq_monetize_answer_before", "FAQ monetize answer before link", 600, "It depends on the license in your quotation. Tell us where and how you plan to publish, including monetized YouTube, Twitch, or TikTok content, and we will confirm what your license allows before you publish. See", "FAQ · Questions & answers · text", "Questions & answers", "textarea"],
    ["faq", "faq_monetize_answer_after", "FAQ monetize answer after link", 90, "for the full summary.", "FAQ · Questions & answers · text", "Questions & answers", "text"],
    ["faq", "faq_examples_answer_before", "FAQ examples answer before link", 90, "Yes. Listen to samples on the", "FAQ · Questions & answers · text", "Questions & answers", "text"],
    ["faq", "faq_examples_answer_after", "FAQ examples answer after link", 220, "page, and check the Free Audio library for free sounds and their usage notes before downloading.", "FAQ · Questions & answers · text", "Questions & answers", "textarea"],
    ["studio", "studio_session_producer", "Studio producer session label", 60, "SESSION · PRODUCER", "Studio · Producer cards · text", "Producer cards", "text"],
    ["studio", "studio_profile_preparation", "Studio profile preparation text", 90, "Profile in preparation", "Studio · Producer cards · fallback", "Producer cards", "text"],
    ["studio", "studio_open_profile_aria", "Studio open profile label ({name})", 90, "Open {name} profile", "Studio · Producer cards · aria-label", "Producer cards", "text"],
    ["studio", "studio_close_profile_aria", "Studio close profile label", 90, "Close producer profile", "Studio · Producer profile · aria-label", "Producer profile", "text"],
    ["studio", "studio_all_producers", "Studio all producers filter", 60, "All producers", "Studio · Producer filter", "Producer cards", "text"],
    ["studio", "studio_unnamed_producer", "Studio unnamed producer fallback", 60, "Unnamed producer", "Studio · Producer cards · fallback", "Producer cards", "text"],
    ["seo", "seo_title", "SEO browser title (Home/default)", 120, "Perivelle Studio: Sound that brings your world to life", "SEO · title", "Search & sharing", "text"],
    ["seo", "seo_description", "SEO meta description", 220, "Perivelle Studio creates original music, sound design, and audio experiences for VTubers, streamers, and creators.", "SEO · meta description", "Search & sharing", "textarea"],
    ["seo", "seo_og_title", "SEO social share title", 120, "Perivelle Studio: Sound that brings your world to life", "SEO · Open Graph title", "Search & sharing", "text"],
    ["seo", "seo_og_description", "SEO social share description", 220, "Original music, sound design, and audio experiences for VTubers, streamers, and creators.", "SEO · Open Graph description", "Search & sharing", "textarea"],
    ["seo", "seo_title_home", "SEO Home tab title (overrides browser title)", 90, "Perivelle Studio: Sound that brings your world to life", "SEO · Home document title", "Page titles", "text"],
    ["seo", "seo_title_works", "SEO Works tab title", 90, "Works | Perivelle", "SEO · Works document title", "Page titles", "text"],
    ["seo", "seo_title_services", "SEO Services tab title", 90, "Services | Perivelle", "SEO · Services document title", "Page titles", "text"],
    ["seo", "seo_title_studio", "SEO Studio tab title", 90, "Studio | Perivelle", "SEO · Studio document title", "Page titles", "text"],
    ["seo", "seo_title_commission", "SEO Commission tab title", 90, "Commission | Perivelle", "SEO · Commission document title", "Page titles", "text"],
    ["seo", "seo_title_track", "SEO Track tab title", 90, "Track Commission | Perivelle", "SEO · Track document title", "Page titles", "text"],
    ["seo", "seo_title_freebies", "SEO Freebies tab title", 90, "Free Audio Downloads | Perivelle", "SEO · Freebies document title", "Page titles", "text"],
    ["seo", "seo_title_faq", "SEO FAQ tab title", 90, "FAQ | Perivelle", "SEO · FAQ document title", "Page titles", "text"],
    ["seo", "seo_title_license", "SEO License tab title", 90, "Licensing | Perivelle", "SEO · License document title", "Page titles", "text"],
    ["system", "system_skip_to_content", "System skip to content", 60, "Skip to content", "System · accessibility link", "Accessibility", "text"],
    ["system", "system_theme_to_light", "System switch to light mode", 60, "Switch to light mode", "System · theme button tooltip", "Theme", "text"],
    ["system", "system_theme_to_dark", "System switch to dark mode", 60, "Switch to dark mode", "System · theme button tooltip", "Theme", "text"],
    ["system", "system_loading_settings_error", "System settings load error", 160, "Public studio settings could not be loaded.", "System · error message", "Errors", "textarea"],
    ["system", "system_something_wrong", "System generic error", 160, "Something went wrong. Please try again later.", "System · error message", "Errors", "textarea"],
    ["player", "player_play_aria", "Player play label", 60, "Play audio", "Player · aria-label", "Controls", "text"],
    ["player", "player_pause_aria", "Player pause label", 60, "Pause audio", "Player · aria-label", "Controls", "text"],
    ["player", "player_mute_aria", "Player mute label", 60, "Mute audio", "Player · aria-label", "Controls", "text"],
    ["player", "player_unmute_aria", "Player unmute label", 60, "Unmute audio", "Player · aria-label", "Controls", "text"],
    ["player", "player_expand_aria", "Player expand label", 60, "Expand audio player", "Player · aria-label", "Controls", "text"],
    ["player", "player_collapse_aria", "Player collapse label", 60, "Collapse audio player", "Player · aria-label", "Controls", "text"],
    ["player", "player_no_bgm", "Player empty title", 60, "No BGM yet", "Player · empty state", "Empty & errors", "text"],
    ["player", "player_empty_slot", "Player empty slot text", 90, "AUDIO SLOT · No BGM uploaded yet", "Player · empty state", "Empty & errors", "text"],
    ["player", "player_audio_load_error", "Player audio load error", 90, "Audio could not be loaded", "Player · error", "Empty & errors", "text"],
    ["player", "player_audio_play_error", "Player audio play error", 120, "Audio could not be played. Check the file URL.", "Player · error", "Empty & errors", "textarea"],
    ["player", "player_waveform_unavailable", "Player waveform unavailable", 120, "Audio mode · waveform unavailable for this source", "Player · status", "Empty & errors", "textarea"],
    ["player", "player_tap_play", "Player tap to play", 90, "Tap play to start audio", "Player · status", "Empty & errors", "text"],
    ["player", "player_play_title_aria", "Player play title label ({title})", 90, "Play {title}", "Player · aria-label template", "Controls", "text"],
    ["player", "player_pause_title_aria", "Player pause title label ({title})", 90, "Pause {title}", "Player · aria-label template", "Controls", "text"],
    ["player", "player_retry_title_aria", "Player retry title label ({title})", 90, "Retry play {title}", "Player · aria-label template", "Controls", "text"],
    ["works", "works_play_title_aria", "Works play title label ({title})", 90, "Play {title}", "Works · aria-label template", "Tracklist", "text"],
    ["works", "works_no_audio_yet", "Works no audio label", 60, "No audio yet", "Works · track status", "Tracklist", "text"],
    ["works", "works_empty_title", "Works empty title", 60, "No works yet", "Works · empty state", "Empty states", "text"],
    ["works", "works_empty_text", "Works empty text", 160, "No published works yet. Categories appear here once they have works.", "Works · empty state", "Empty states", "textarea"],
    ["works", "works_empty_category_title", "Works empty category title", 90, "No works in this category yet", "Works · empty state", "Empty states", "text"],
    ["works", "works_empty_category_text", "Works empty category text", 120, "Nothing here yet. Try All Works.", "Works · empty state", "Empty states", "textarea"],
    ["works", "works_empty_filter_text", "Works empty filter text", 220, "Nothing matches this category + producer filter. Try All producers or another category.", "Works · empty state", "Empty states", "textarea"],
    ["works", "works_no_audio_view", "Works no audio in view", 90, "No work with audio in this view yet", "Works · player status", "Empty states", "text"],
    ["services", "services_dialog_eyebrow", "Services dialog eyebrow", 60, "PERIVELLE SERVICE", "Services · detail dialog", "Detail dialog", "text"],
    ["services", "services_dialog_close_aria", "Services dialog close label", 60, "Close service details", "Services · detail dialog aria-label", "Detail dialog", "text"],
    ["services", "services_dialog_cta", "Services dialog call to action", 60, "Start a commission", "Services · detail dialog button", "Detail dialog", "text"],
    ["services", "services_at_a_glance", "Services dialog at a glance heading", 60, "At a glance", "Services · detail dialog heading", "Detail dialog", "text"],
    ["services", "services_terms_heading", "Services dialog terms heading", 60, "Service terms", "Services · detail dialog heading", "Detail dialog", "text"],
    ["services", "services_faq_heading", "Services dialog FAQ heading", 90, "Frequently asked questions", "Services · detail dialog heading", "Detail dialog", "text"],
    ["services", "services_package_note", "Services package note", 220, "Package details and optional add-ons can be discussed with our team when you request a quote.", "Services · detail dialog note", "Detail dialog", "textarea"],
    ["services", "services_explore_button", "Services explore button", 60, "Explore service", "Services · card button", "Cards", "text"],
    ["services", "services_catalogue_updating", "Services catalogue updating", 90, "Our service catalogue is being updated.", "Services · empty state", "Cards", "text"],
    ["services", "services_start_commission", "Services start commission button", 60, "Start commission", "Services · card button", "Cards", "text"],
    ["services", "services_start_for_aria", "Services start for label ({title})", 90, "Start a commission for {title}", "Services · aria-label template", "Cards", "text"],
    ["services", "services_contact_quote", "Services contact for quote", 60, "CONTACT FOR A QUOTE", "Services · price label", "Cards", "text"],
    ["freebies", "freebies_empty_title", "Freebies empty title", 90, "Your first free drop is waiting.", "Freebies · empty state", "Empty states", "text"],
    ["freebies", "freebies_empty_text", "Freebies empty text", 120, "The first free drop is on its way, check back soon.", "Freebies · empty state", "Empty states", "textarea"],
    ["freebies", "freebies_no_drops_title", "Freebies no drops title", 60, "No drops yet.", "Freebies · empty state", "Empty states", "text"],
    ["freebies", "freebies_download_button", "Freebies download button", 60, "Download", "Freebies · button", "Tracklist", "text"],
    ["freebies", "freebies_download_aria", "Freebies download label ({title})", 90, "Download {title}", "Freebies · aria-label template", "Tracklist", "text"],
    ["freebies", "freebies_seek_aria", "Freebies seek label ({title})", 90, "Seek in {title}", "Freebies · aria-label template", "Tracklist", "text"],
    ["commission", "commission_sending_status", "Commission sending status", 160, "Sending your commission request securely to Perivelle…", "Commission · form status", "Form messages", "textarea"],
    ["commission", "commission_send_button_sending", "Commission sending button", 60, "Sending request…", "Commission · submit button", "Form messages", "text"],
    ["commission", "commission_success_status", "Commission success status ({requestId})", 220, "Request received. Your Request ID is {requestId}.", "Commission · success message", "Form messages", "textarea"],
    ["commission", "commission_success_status_detailed", "Commission detailed success status ({requestId}, {status})", 360, "✦ Request sent successfully! Your Request ID is {requestId} · Status: {status}. Keep this ID for any follow-up. The Perivelle team will contact you on Discord.", "Commission · success message", "Form messages", "textarea"],
    ["commission", "commission_copied_button", "Commission copied button", 60, "Copied ✓", "Commission · copy button", "Form messages", "text"],
    ["commission", "commission_copy_select_button", "Commission copy fallback button", 60, "Select ID to copy", "Commission · copy button", "Form messages", "text"],
    ["commission", "commission_send_error", "Commission send error", 160, "Your request could not be sent. Please try again.", "Commission · error message", "Form messages", "textarea"],
    ["commission", "commission_terms_agreement", "Commission terms agreement", 160, "I have read and agree to the Terms of Service.", "Commission · terms checkbox", "Terms dialog", "textarea"],
    ["commission", "commission_terms_read_button", "Commission read terms button", 60, "Read Terms of Service", "Commission · terms button", "Terms dialog", "text"],
    ["commission", "commission_terms_close_aria", "Commission close terms label", 60, "Close Terms", "Commission · terms dialog aria-label", "Terms dialog", "text"],
    ["commission", "commission_terms_eyebrow", "Commission terms eyebrow", 90, "PERIVELLE · TERMS OF SERVICE", "Commission · terms dialog", "Terms dialog", "text"],
    ["commission", "commission_terms_title", "Commission terms title", 60, "Terms of Service", "Commission · terms dialog heading", "Terms dialog", "text"],
    ["track", "track_checking_button", "Track checking button", 60, "Checking…", "Track · submit button", "Lookup messages", "text"],
    ["track", "track_looking_up_status", "Track looking up status", 120, "Looking up your commission securely…", "Track · status", "Lookup messages", "textarea"],
    ["track", "track_not_found_error", "Track not found error", 120, "We could not find that Request ID.", "Track · error", "Lookup messages", "textarea"],
    ["track", "track_unavailable_error", "Track unavailable error", 160, "Tracking is temporarily unavailable. Please try again.", "Track · error", "Lookup messages", "textarea"],
    ["track", "track_status_awaiting_review_label", "Track status label: Awaiting Review", 90, "Awaiting Review", "Track · journey status label", "Status text", "text"],
    ["track", "track_status_awaiting_review_note", "Track status note: Awaiting Review", 160, "Our team is reviewing your brief.", "Track · journey status note", "Status text", "textarea"],
    ["track", "track_status_quotation_sent_label", "Track status label: Quotation Sent", 90, "Quotation Sent", "Track · journey status label", "Status text", "text"],
    ["track", "track_status_quotation_sent_note", "Track status note: Quotation Sent", 160, "Your quotation has been prepared and sent.", "Track · journey status note", "Status text", "textarea"],
    ["track", "track_status_awaiting_payment_label", "Track status label: Awaiting Payment", 90, "Awaiting Payment", "Track · journey status label", "Status text", "text"],
    ["track", "track_status_awaiting_payment_note", "Track status note: Awaiting Payment", 160, "Your order is waiting for payment confirmation.", "Track · journey status note", "Status text", "textarea"],
    ["track", "track_status_in_production_label", "Track status label: In Production", 90, "In Production", "Track · journey status label", "Status text", "text"],
    ["track", "track_status_in_production_note", "Track status note: In Production", 160, "Your commission is currently being produced.", "Track · journey status note", "Status text", "textarea"],
    ["track", "track_status_revision_label", "Track status label: Revision", 90, "Revision", "Track · journey status label", "Status text", "text"],
    ["track", "track_status_revision_note", "Track status note: Revision", 160, "Your commission is in the agreed revision stage.", "Track · journey status note", "Status text", "textarea"],
    ["track", "track_status_completed_label", "Track status label: Completed", 90, "Completed", "Track · journey status label", "Status text", "text"],
    ["track", "track_status_completed_note", "Track status note: Completed", 160, "Your commission has been completed.", "Track · journey status note", "Status text", "textarea"],
    ["track", "track_status_waiting_client_label", "Track status label: Waiting for client response", 90, "Waiting for client response", "Track · journey status label", "Status text", "text"],
    ["track", "track_status_waiting_client_note", "Track status note: Waiting for client response", 160, "Waiting for client response", "Track · journey status note", "Status text", "textarea"],
    ["track", "track_status_demo_feedback_label", "Track status label: Demo ready: Awaiting feedback", 90, "Demo ready: Awaiting feedback", "Track · journey status label", "Status text", "text"],
    ["track", "track_status_demo_feedback_note", "Track status note: Demo ready: Awaiting feedback", 160, "Demo ready: Awaiting feedback", "Track · journey status note", "Status text", "textarea"],
    ["track", "track_status_preparing_delivery_label", "Track status label: Preparing final delivery", 90, "Preparing final delivery", "Track · journey status label", "Status text", "text"],
    ["track", "track_status_preparing_delivery_note", "Track status note: Preparing final delivery", 160, "Preparing final delivery", "Track · journey status note", "Status text", "textarea"],
    ["track", "track_status_on_hold_label", "Track status label: On Hold", 90, "On Hold", "Track · journey status label", "Status text", "text"],
    ["track", "track_status_on_hold_note", "Track status note: On Hold", 160, "Contact Perivelle for details", "Track · journey status note", "Status text", "textarea"],
    ["track", "track_status_cancelled_label", "Track status label: Cancelled", 90, "Cancelled", "Track · journey status label", "Status text", "text"],
    ["track", "track_status_cancelled_note", "Track status note: Cancelled", 160, "Contact Perivelle for details", "Track · journey status note", "Status text", "textarea"],
    ["track", "track_status_fallback_note", "Track status fallback note", 120, "Please contact Perivelle if you need more information.", "Track · result text", "Status text", "text"],
    ["track", "track_preview_link", "Track preview link", 120, "Preview", "Track · result text", "Status text", "text"],
    ["track", "track_final_delivery_link", "Track final delivery link", 120, "Final delivery", "Track · result text", "Status text", "text"],
    ["track", "track_step_passed", "Track step passed", 120, "Passed", "Track · result text", "Status text", "text"],
    ["track", "track_step_pending", "Track step pending", 120, "Pending", "Track · result text", "Status text", "text"],
    ["works", "works_category_sub_all", "Works category subtitle: all", 90, "All studio works", "Works · Categories", "Categories", "text"],
    ["works", "works_category_sub_bgm", "Works category subtitle: bgm", 90, "Loops for streams", "Works · Categories", "Categories", "text"],
    ["works", "works_category_sub_alerts", "Works category subtitle: alerts", 90, "Follow · sub · raid", "Works · Categories", "Categories", "text"],
    ["works", "works_category_sub_stinger", "Works category subtitle: stinger", 90, "Short transitions", "Works · Categories", "Categories", "text"],
    ["works", "works_category_sub_og", "Works category subtitle: og", 90, "Original songs", "Works · Categories", "Categories", "text"],
    ["works", "works_category_sub_lore", "Works category subtitle: lore", 90, "Story music", "Works · Categories", "Categories", "text"],
    ["works", "works_category_sub_podcast", "Works category subtitle: podcast", 90, "Intro & bed", "Works · Categories", "Categories", "text"],
    ["works", "works_category_sub_cover", "Works category subtitle: cover", 90, "Cover songs", "Works · Categories", "Categories", "text"],
    ["works", "works_category_sub_bundle", "Works category subtitle: bundle", 90, "Bundled audio", "Works · Categories", "Categories", "text"],
    ["works", "works_category_sub_other", "Works category subtitle: other", 90, "Custom audio", "Works · Categories", "Categories", "text"],
    ["works", "works_waveform_motif", "Works waveform motif tooltip", 90, "Waveform motif", "Works · Tracklist", "Tracklist", "text"],
    ["works", "works_waveform_seek", "Works waveform seek tooltip", 90, "Waveform — click to seek", "Works · Tracklist", "Tracklist", "text"],
    ["works", "works_waveform_motif_seek", "Works waveform motif seek tooltip", 90, "Waveform motif — click to seek", "Works · Tracklist", "Tracklist", "text"],
    ["works", "works_featured_prefix", "Works featured prefix", 90, "Featured: ", "Works · Tracklist", "Tracklist", "text"],
    ["works", "works_cover_prefix", "Works cover prefix", 90, "Cover: ", "Works · Tracklist", "Tracklist", "text"],
    ["works", "works_featured_badge", "Works featured badge", 90, "FEATURED", "Works · Tracklist", "Tracklist", "text"],
    ["works", "works_count_template", "Works count ({shown}, {total}, {unit})", 90, "{shown} of {total} {unit}", "Works · Tracklist", "Tracklist", "text"],
    ["works", "works_count_unit_one", "Works count singular", 90, "work", "Works · Tracklist", "Tracklist", "text"],
    ["works", "works_count_unit_many", "Works count plural", 90, "works", "Works · Tracklist", "Tracklist", "text"],
    ["works", "works_empty_producer_category", "Works empty producer category ({producer}, {category})", 90, "No works by {producer} in {category}", "Works · Empty states", "Empty states", "text"],
    ["works", "works_empty_producer", "Works empty producer ({producer})", 90, "No works by {producer} yet", "Works · Empty states", "Empty states", "text"],
    ["works", "works_no_audio_preview_category", "Works no audio preview category ({category})", 90, "No audio preview in {category} yet", "Works · Empty states", "Empty states", "text"],
    ["works", "works_play_first_aria", "Works play first label ({title})", 90, "Play first audio work: {title}", "Works · Tracklist", "Tracklist", "text"],
    ["works", "works_pause_first_aria", "Works pause first label ({title})", 90, "Pause first audio work: {title}", "Works · Tracklist", "Tracklist", "text"],
    ["works", "works_retry_first_aria", "Works retry first label ({title})", 90, "Retry play first audio work: {title}", "Works · Tracklist", "Tracklist", "text"],
    ["freebies", "freebies_preview_available", "Freebies preview available", 90, "Preview available", "Freebies · Tracklist", "Tracklist", "text"],
    ["freebies", "freebies_download_opens", "Freebies download opens ({date})", 90, "Download opens {date}", "Freebies · Tracklist", "Tracklist", "text"],
    ["freebies", "freebies_soon_button", "Freebies soon button", 90, "Soon", "Freebies · Tracklist", "Tracklist", "text"],
    ["freebies", "freebies_all_category", "Freebies all category", 90, "All", "Freebies · Categories", "Categories", "text"],
    ["services", "services_starting_at", "Services starting at label", 90, "STARTING AT · ", "Services · Cards", "Cards", "text"],
    ["services", "services_fixed_price", "Services fixed price label", 90, "FIXED PRICE · ", "Services · Cards", "Cards", "text"],
    ["services", "services_packages_available", "Services packages available", 90, "PACKAGES AVAILABLE", "Services · Cards", "Cards", "text"],
    ["services", "services_deliverables_heading", "Services deliverables heading", 90, "Deliverables", "Services · Detail dialog", "Detail dialog", "text"],
    ["services", "services_estimated_delivery", "Services estimated delivery", 90, "Estimated delivery", "Services · Detail dialog", "Detail dialog", "text"],
    ["services", "services_included_revisions", "Services included revisions", 90, "Included revisions", "Services · Detail dialog", "Detail dialog", "text"],
    ["license", "license_version_prefix", "License version prefix", 90, "Version ", "License · Terms", "Terms", "text"],
    ["license", "license_effective_prefix", "License effective prefix", 90, "Effective ", "License · Terms", "Terms", "text"],
    ["freebies", "freebies_latest_badge", "Freebies latest badge", 60, "LATEST", "Freebies · tracklist badge", "Tracklist", "text"],
    ["freebies", "freebies_usage_notes", "Freebies usage notes label", 60, "Usage notes", "Freebies · usage disclosure", "Tracklist", "text"],
    ["freebies", "freebies_count_template", "Freebies count ({count}, {unit}, {categories})", 120, "{count} {unit} · {categories} · Perivelle Studio", "Freebies · summary", "Categories", "textarea"],
    ["freebies", "freebies_count_unit_one", "Freebies count singular", 60, "track", "Freebies · summary", "Categories", "text"],
    ["freebies", "freebies_count_unit_many", "Freebies count plural", 60, "tracks", "Freebies · summary", "Categories", "text"],
    ["services", "services_dialog_fallback_description", "Services dialog fallback description", 160, "Get in touch with our team to discuss this service.", "Services · detail dialog fallback", "Detail dialog", "textarea"],
    ["player", "player_original_audio_suffix", "Player original audio suffix", 90, "ORIGINAL AUDIO", "Player · Status", "Status", "text"],
    ["player", "player_artist_default", "Player artist default", 90, "Perivelle Studio", "Player · Status", "Status", "text"],
    ["player", "player_title_default", "Player title default", 90, "Perivelle audio", "Player · Status", "Status", "text"],
    ["home", "home_availability_label", "Home availability label", 90, "COMMISSION AVAILABILITY", "Home · Availability", "Availability", "text"],
    ["home", "home_availability_status_fallback", "Home availability status fallback", 90, "Status update soon", "Home · Availability", "Availability", "text"],
    ["home", "home_availability_batch_fallback", "Home availability batch fallback", 90, "Batch details will appear here", "Home · Availability", "Availability", "text"],
    ["home", "home_availability_slots_fallback", "Home availability slots fallback", 90, "Check back for available slots", "Home · Availability", "Availability", "text"],
    ["home", "home_availability_aria_template", "Home availability aria ({status}, {batch}, {slots})", 90, "Commission availability, {status}, {batch}, {slots}", "Home · Availability", "Availability", "text"],
    ["commission", "commission_choose_option", "Commission choose option", 90, "Choose an option", "Commission · Form messages", "Form messages", "text"],
    ["commission", "commission_request_received_button", "Commission request received button", 90, "Request received ✓", "Commission · Form messages", "Form messages", "text"],
    ["commission", "commission_try_again_button", "Commission try again button", 90, "Try again", "Commission · Form messages", "Form messages", "text"],
    ["commission", "commission_success_copy", "Commission success copy", 220, "Thank you for choosing Perivelle. We’ve received your brief and will contact you on Discord after reviewing it.", "Commission · Form messages", "Form messages", "textarea"],
    ["commission", "commission_success_copy_pending", "Commission success copy notification pending", 220, "Your brief has been saved successfully. Our team’s notification is delayed, but your Request ID is ready for tracking.", "Commission · Form messages", "Form messages", "textarea"],
    ["works", "works_untitled", "Works untitled fallback", 90, "Untitled work", "Works · Tracklist", "Tracklist", "text"],
    ["works", "works_producer_role_default", "Works producer role default", 90, "Producer", "Works · Tracklist", "Tracklist", "text"],
    ["home", "home_featured_badge", "Home featured badge", 90, "★ FEATURED", "Home · Selected works", "Selected works", "text"],
    ["home", "home_watch_button", "Home watch button", 90, "Watch ↗", "Home · Selected works", "Selected works", "text"],
    ["home", "home_commission_like_this", "Home commission like this", 90, "Commission something like this", "Home · Selected works", "Selected works", "text"],
    ["works", "works_category_aria_template", "Works category aria ({category}, {count}, {unit})", 90, "{category}, {count} {unit}", "Works · Categories", "Categories", "text"],
    ["services", "services_artwork_aria", "Services artwork aria ({title})", 90, "{title} service artwork", "Services · Cards", "Cards", "text"],
    ["services", "services_bundle_badge", "Services bundle badge", 90, "★ BUNDLE", "Services · Cards", "Cards", "text"],
    ["services", "services_delivery_chip", "Services delivery chip ({days})", 90, "DELIVERY ~{days} DAYS", "Services · Cards", "Cards", "text"],
    ["services", "services_revision_chip_one", "Services revision chip singular ({count})", 90, "{count} REVISION INCLUDED", "Services · Cards", "Cards", "text"],
    ["services", "services_revision_chip_many", "Services revision chip plural ({count})", 90, "{count} REVISIONS INCLUDED", "Services · Cards", "Cards", "text"],
    ["home", "home_glance_kicker", "Home services glance kicker", 90, "TRACK · PERIVELLE", "Home · Services glance", "Services glance", "text"],
    ["home", "home_glance_aria_template", "Home glance aria ({title}, {price})", 90, "{title}, {price}. View services", "Home · Services glance", "Services glance", "text"],
    ["home", "home_glance_loop_ready", "Home glance loop ready suffix", 90, "LOOP-READY", "Home · Services glance", "Services glance", "text"],
    ["services", "services_packages_heading", "Services packages heading", 90, "Packages", "Services · Detail dialog", "Detail dialog", "text"],
    ["services", "services_addons_heading", "Services add-ons heading", 90, "Add-ons", "Services · Detail dialog", "Detail dialog", "text"],
    ["services", "services_option_default", "Services option default", 90, "Option", "Services · Detail dialog", "Detail dialog", "text"],
    ["services", "services_contact_quote_sentence", "Services contact quote sentence case", 90, "Contact for a quote", "Services · Detail dialog", "Detail dialog", "text"],
    ["services", "services_option_delivery", "Services option delivery ({days})", 90, "{days} day delivery", "Services · Detail dialog", "Detail dialog", "text"],
    ["services", "services_option_revisions", "Services option revisions ({count})", 90, "{count} revisions", "Services · Detail dialog", "Detail dialog", "text"],
    ["services", "services_option_extra_days", "Services option extra days ({days})", 90, "+{days} delivery days", "Services · Detail dialog", "Detail dialog", "text"],
    ["services", "services_days_value", "Services days value ({days})", 90, "{days} days", "Services · Detail dialog", "Detail dialog", "text"],
    ["services", "services_what_we_need", "Services what we need heading", 90, "What we need from you", "Services · Detail dialog", "Detail dialog", "text"],
    ["services", "services_dialog_title_default", "Services dialog title default", 90, "Audio service", "Services · Detail dialog", "Detail dialog", "text"],
    ["services", "services_dialog_artwork_alt", "Services dialog artwork alt ({title})", 90, "{title} artwork", "Services · Detail dialog", "Detail dialog", "text"],
    ["studio", "studio_portrait_alt", "Studio portrait alt ({name})", 90, "{name}, producer portrait", "Studio · Producer cards", "Producer cards", "text"],
    ["studio", "studio_profile_eyebrow", "Studio profile eyebrow", 90, "PERIVELLE SOUND COLLECTIVE", "Studio · Producer profile", "Producer profile", "text"],
    ["studio", "studio_profile_name_default", "Studio profile name default", 90, "Producer Name", "Studio · Producer profile", "Producer profile", "text"],
    ["studio", "studio_profile_role_default", "Studio profile role default", 90, "Music Producer · Role placeholder", "Studio · Producer profile", "Producer profile", "text"],
    ["studio", "studio_profile_bio_placeholder", "Studio profile bio placeholder", 220, "A short introduction about this producer will appear here. Share their sound, creative approach, and the kind of projects they love working on.", "Studio · Producer profile", "Producer profile", "textarea"],
    ["studio", "studio_profile_portrait_alt", "Studio profile portrait alt ({name})", 90, "{name} portrait", "Studio · Producer profile", "Producer profile", "text"],
    ["studio", "studio_selected_works_heading", "Studio selected works heading", 90, "Selected works", "Studio · Producer profile", "Producer profile", "text"],
    ["studio", "studio_selected_work_default", "Studio selected work category default", 90, "Selected work", "Studio · Producer profile", "Producer profile", "text"],
    ["studio", "studio_view_works_link", "Studio view works link", 90, "View works ↗", "Studio · Producer profile", "Producer profile", "text"],
    ["studio", "studio_explore_portfolio_link", "Studio explore portfolio link", 90, "Explore portfolio ↗", "Studio · Producer profile", "Producer profile", "text"],
    ["freebies", "freebies_category_bgm", "Freebies category BGM", 90, "BGM", "Freebies · Categories", "Categories", "text"],
    ["freebies", "freebies_category_alerts", "Freebies category alerts", 90, "Sound Alerts", "Freebies · Categories", "Categories", "text"],
    ["freebies", "freebies_category_stinger", "Freebies category stinger", 90, "Stinger", "Freebies · Categories", "Categories", "text"],
    ["freebies", "freebies_untitled", "Freebies untitled fallback", 90, "Untitled", "Freebies · Tracklist", "Tracklist", "text"],
    ["freebies", "freebies_artist_default", "Freebies artist default", 90, "Perivelle Studio", "Freebies · Tracklist", "Tracklist", "text"],
    ["freebies", "freebies_release_tba", "Freebies release date TBA", 90, "Release date to be announced", "Freebies · Tracklist", "Tracklist", "text"],
    ["faq", "faq_count_template", "FAQ count ({count})", 90, "{count} questions", "Faq · Search", "Search", "text"],
    ["faq", "faq_count_filtered_template", "FAQ filtered count ({shown}, {count})", 90, "{shown} of {count} questions", "Faq · Search", "Search", "text"],
  ];
  var PAGE_ORDER = ["general","welcome","navigation","home","works","services","studio","commission","track","freebies","faq","license","footer","player","system","seo"];
  var PAGE_LABELS = {general:"General & Branding",welcome:"Welcome Screen",navigation:"Navigation",home:"Home",works:"Works",services:"Services",studio:"Studio",commission:"Commission",track:"Track Order",freebies:"Freebies",faq:"FAQ",license:"License",footer:"Footer",player:"Audio Player",system:"System Messages",seo:"SEO"};
  PAGE_ORDER.forEach(function (key) {
    if (!getPage(key)) PAGES.push({ key: key, label: PAGE_LABELS[key], fields: [] });
  });
  PAGES.sort(function (a,b) { return PAGE_ORDER.indexOf(a.key)-PAGE_ORDER.indexOf(b.key); });
  PAGES.forEach(function (page) { page.label = PAGE_LABELS[page.key] || page.label; });
  EXTRA_FIELDS.forEach(function (row) {
    var page = getPage(row[0]);
    if (!page || getField(row[0], row[1])) return;
    var field = row[7] === "textarea"
      ? area(row[1], row[2], row[3], row[4], row[5])
      : text(row[1], row[2], row[3], row[4], row[5]);
    field.group = row[6];
    page.fields.push(field);
  });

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
