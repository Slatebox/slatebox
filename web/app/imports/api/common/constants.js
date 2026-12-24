const CONSTANTS = {
  ipWhitelist: ['127.0.0.1'],
  guestCollaboratorCookieId: 'slatebox_guestCollaboratorId',
  // what a visitor's browser keeps for a day (guest-secret.mjs)
  guestSecretCookieId: 'slatebox_guestSecret',
  fonts: [
    { val: 'arial', name: 'Arial' },
    { val: 'times-new-roman', name: 'Times New Roman' },
    { val: 'georgia', name: 'Georgia' },
    { val: 'courier-prime', name: 'Courier Prime' },
    { val: 'indie-flower', name: 'Indie Flower' },
    { val: 'abril-fatface', name: 'Abril Fatface' },
    { val: 'bangers', name: 'Bangers' },
    { val: 'caveat', name: 'Caveat' },
    { val: 'eb-garamond', name: 'EB Garamond' },
    { val: 'fredoka-one', name: 'Fredoka One' },
    { val: 'graduate', name: 'Graduate' },
    { val: 'gravitas-one', name: 'Gravitas One' },
    { val: 'ibm-plex-mono', name: 'IBM Plex Mono' },
    { val: 'ibm-plex-sans', name: 'IBM Plex Sans' },
    { val: 'ibm-plex-serif', name: 'IBM Plex Serif' },
    { val: 'lemon', name: 'Lemon' },
    { val: 'lora', name: 'Lora' },
    { val: 'nixie-one', name: 'Nixie One' },
    { val: 'noto-sans', name: 'Noto Sans' },
    { val: 'open-sans', name: 'Open Sans' },
    { val: 'poppins', name: 'Poppins' },
    { val: 'pt-sans', name: 'PT Sans' },
    { val: 'pt-sans-narrow', name: 'PT Sans Narrow' },
    { val: 'pt-serif', name: 'PT Serif' },
    { val: 'permanent-marker', name: 'Permanent Marker' },
    { val: 'rammetto-one', name: 'Rammetto One' },
    { val: 'roboto', name: 'Roboto' },
    { val: 'roboto-condensed', name: 'Roboto Condensed' },
    { val: 'roboto-mono', name: 'Roboto Mono' },
    { val: 'roboto-slab', name: 'Roboto Slab' },
    { val: 'rubik', name: 'Rubik' },
    { val: 'titan-one', name: 'Titan One' },
    { val: 'urbanist', name: 'Urbanist' },
  ],
  ai: {
    engines: {
      chatgpt: 'chatgpt',
    },
    types: {
      scratch: 'scratch',
      template: 'template',
      conversation: 'conversation',
    },
    state: {
      pending: 'pending',
      failed: 'failed',
      complete: 'complete',
    },
    role: {
      coordinator: 'coordinator',
      node: 'node',
      attribute: 'attribute',
    },
    layoutStrategy: {
      mindmap: {
        name: 'mindmap',
        display: 'Mind Map',
        description:
          'Engage the unicorns: Provide a concept you would like automagically mind-mapped',
      },
      url: {
        name: 'url',
        display: 'URL to Diagram',
        description: 'Engage the unicorns: Turn a URL into a diagram',
      },
    },
    wordsPerNode: {
      5: {
        display: '5 words',
        description: 'Leave lots to the imagination',
      },
      15: {
        display: '15 words',
        description: 'Provide a brief level of detail',
      },
      25: {
        display: '25 words',
        description: 'Provide a moderate level of detail',
      },
      35: {
        display: '35 words',
        description: 'Provide a comprehensive level of detail',
      },
      45: {
        display: '45 words',
        description: 'Provide a throrough level of detail',
      },
      55: {
        display: '55 words',
        description: 'Provide a meticulous level of detail',
      },
      65: {
        display: '65 words',
        description: 'Provide a exhaustive level of detail',
      },
    },
    levelOfDetail: {
      1: {
        display: 'Minimal',
        description: 'Provide a minimal level of detail',
      },
      2: { display: 'Basic', description: 'Digs in a little more' },
      3: {
        display: 'Moderate',
        description: 'Moderately deep information',
      },
      4: {
        display: 'Comprehensive',
        description: 'A pretty deep understanding',
      },
      5: {
        display: 'Thorough',
        description: 'Attempting to cover all the information',
      },
      6: {
        display: 'Meticulous',
        description: 'OCD Much? Here you go.',
      },
      7: {
        display: 'Exhaustive',
        description: 'OK. This is the best we can do.',
      },
    },
    tone: {
      neutral: {
        name: 'neutral',
        display: 'Neutral',
        description:
          'A straightforward and factual tone, without any particular emotional connotation.',
      },
      informative: {
        name: 'informative',
        display: 'Informative',
        description:
          'A helpful and explanatory tone, geared towards conveying information clearly and accurately.',
      },
      playful: {
        name: 'playful',
        display: 'Playful',
        description:
          'A lighthearted and whimsical tone, aimed at making the conversation more fun and enjoyable.',
      },
      enthusiastic: {
        name: 'enthusiastic',
        display: 'Enthusiastic',
        description:
          'A tone of excitement and enthusiasm, designed to convey a sense of energy and positivity.',
      },
      satirical: {
        name: 'satirical',
        display: 'Satirical',
        description:
          'A tone that satirizes the subject matter as "legitimate".',
      },
      cynical: {
        name: 'cynical',
        display: 'Cynical',
        description:
          'A tone that expresses skepticism and doubt, often with a touch of irony or sarcasm.',
      },
      empathetic: {
        name: 'empathetic',
        display: 'Empathetic',
        description:
          "A tone that conveys understanding and compassion, geared towards acknowledging the emotions and concerns of the person you're speaking with.",
      },
      philosophical: {
        name: 'philosophical',
        display: 'Philosophical',
        description:
          'A tone that explores abstract ideas and concepts, often with a contemplative and reflective quality.',
      },
      witty: {
        name: 'witty',
        display: 'Witty',
        description:
          'A tone that uses clever wordplay and humor to make a point or lighten the mood.',
      },
      confident: {
        name: 'confident',
        display: 'Confident',
        description:
          'A tone that conveys certainty and authority, designed to inspire trust and confidence in your ideas.',
      },
      creative: {
        name: 'creative',
        display: 'Creative',
        description:
          'A tone that encourages experimentation and innovation, geared towards exploring new and unconventional ideas.',
      },
    },
    audit: {
      types: {
        unableToSaveNode: 'unableToSaveNode',
        unableToSaveAttribNode: 'unableToSaveAttribNode',
        unableToParseFinalJson: 'unableToParseFinalJson',
        generalError: 'generalError',
      },
    },
  },
  systemSettings: {
    videoMetaData: 'videoMetaData',
    youTubeAudioToNotesMessage: 'youTubeAudioToNotesMessage',
    presentationPrompts: 'presentationPrompts',
  },
  methods: {
    // one anonymous line per disconnect, sent once connected again (server/metrics/connection.js)
    connection: {
      report: 'connection.report',
    },
    videoHelpGuideLikes: {
      get: 'videoHelpGuideLikes.get',
      post: 'videoHelpGuideLikes.post',
    },
    videoHelpGuides: {
      get: 'videoHelpGuides.get',
    },
    auth: {
      isAuthenticated: 'auth.isAuthenticated',
    },
    // Admin › Updates on a self-hosted server (server/updates/meteor.js); absent on Slatebox Cloud.
    updates: {
      status: 'updates.status',
      checkNow: 'updates.checkNow',
      setPolicy: 'updates.setPolicy',
      adoptTimeZone: 'updates.adoptTimeZone',
      approve: 'updates.approve',
      applyNow: 'updates.applyNow',
      retry: 'updates.retry',
      cancel: 'updates.cancel',
      rollback: 'updates.rollback',
    },
    // The "Made with Slatebox" mark on shared pages (server/made-with/meteor.js): whether it shows
    // here, and a self-hosted server's administrator hiding it.
    madeWith: {
      status: 'madeWith.status',
      setHidden: 'madeWith.setHidden',
    },
    // Server admin (server/admin/meteor.js): whether the signed-in account administers this server,
    // and the admin home's Overview. Plain methods for the admin pages, not registry actions.
    admin: {
      status: 'admin.status',
      dashboard: 'admin.dashboard',
      // Share of voice (server/agent-reach/sov-meteor.js): the panel, its questions, Run now
      shareOfVoice: 'admin.shareOfVoice',
      shareOfVoiceQuestions: 'admin.shareOfVoice.questions',
      shareOfVoiceRun: 'admin.shareOfVoice.run',
      // Growth (server/growth/meteor.js, Slatebox Cloud only): the funnel by source and by week
      growth: 'admin.growth',
      // Installs (server/installs/meteor.js, Slatebox Cloud only): self-host adoption from public counts
      installs: 'admin.installs',
      // Opted-in install registrations (server/installs/registrations-meteor.js, Slatebox Cloud only)
      installRegistrations: 'admin.installRegistrations',
      removeInstallRegistration: 'admin.removeInstallRegistration',
      // The anonymous install count's totals (server/installs/pings-meteor.js, Slatebox Cloud only)
      installPings: 'admin.installPings',
      installHostnames: 'admin.installHostnames',
      // The orphan photo sweep (server/upload-removal.js): a dry run unless apply
      orphanPhotos: 'admin.orphanPhotos',
      // Library demand (server/library/demand-meteor.js): each item's views, plays, completes, copies and shares, 14 days
      libraryDemand: 'admin.libraryDemand',
      // Unlinked subscriptions (server/admin/unlinked-meteor.js): paid ones with no account or team
      unlinked: {
        list: 'admin.unlinked.list',
        cancel: 'admin.unlinked.cancel',
        resolve: 'admin.unlinked.resolve',
      },
    },
    // Send feedback (server/feedback/meteor.js; sending itself is the feedback.send action): where this
    // server's feedback can go, Admin › Feedback (the server administrator only), and a self-hosted
    // server's switch for sending feedback to Slatebox
    feedback: {
      options: 'feedback.options',
      admin: {
        list: 'feedback.admin.list',
        get: 'feedback.admin.get',
        counts: 'feedback.admin.counts',
        digest: 'feedback.admin.digest',
        setStatus: 'feedback.admin.setStatus',
        setTags: 'feedback.admin.setTags',
        reply: 'feedback.admin.reply',
        remove: 'feedback.admin.remove',
        shot: 'feedback.admin.shot',
      },
      settings: {
        get: 'feedback.settings.get',
        set: 'feedback.settings.set',
      },
    },
    // Admin › Phones (server admin) and Account › Devices (each person's own): the Slatebox phone app
    // (server/mobile/phones-methods.mjs)
    phones: {
      status: 'phones.status',
      set: 'phones.set',
      revoke: 'phones.revoke',
      signOutAll: 'phones.signOutAll',
    },
    devices: {
      list: 'devices.list',
      revoke: 'devices.revoke',
      signOutAll: 'devices.signOutAll',
    },
    // Admin › Registration on a self-hosted server: what the installer recorded when it was registered
    registration: {
      status: 'registration.status',
      forget: 'registration.forget',
    },
    // Admin › Registration on a self-hosted server: the anonymous install count's switch (server/installs/telemetry-meteor.js)
    telemetry: {
      status: 'telemetry.status',
      set: 'telemetry.set',
    },
    // The growth funnel's browser reports (server/growth/meteor.js, Slatebox Cloud only)
    growth: {
      visit: 'growth.visit',
      forget: 'growth.forget',
      // agent starters shown or used on a slate (imports/api/common/agent-starters.mjs)
      starter: 'growth.starter',
      // Slatebox Live's ways in seen or opened (imports/api/common/growth.mjs LIVE_ENTRY_STEPS)
      live: 'growth.live',
      // the pay sheet shown or closed without paying (pay funnel; imports/api/common/growth.mjs PAY_STEPS)
      pay: 'growth.pay',
      // "How did you hear about Slatebox?" after an account is made (imports/api/common/found-us.mjs)
      foundUs: 'growth.foundUs',
      // "Bring a teammate" on screen, with why (imports/api/common/growth.mjs TEAMMATE_STEPS)
      teammate: 'growth.teammate',
      // a library item opened or copied, on a phone or a wide screen (imports/api/common/growth.mjs LIBRARY_STEPS)
      library: 'growth.library',
      // a diagram link opened, and Edit or Share pressed on it (imports/api/common/growth.mjs DRAW_STEPS)
      drawLink: 'growth.drawLink',
      // the guest save card's context and outcome (imports/api/common/growth.mjs SAVE_CARD_STEPS)
      saveCard: 'growth.saveCard',
      // the viewer card on someone else's slate: shown, pressed, put away, a copy made, a sign-up (imports/api/common/growth.mjs VIEWER_STEPS)
      viewer: 'growth.viewer',
      // "Keep what you made here" for someone who took part on someone else's slate: shown, pressed, put away, kept, a sign-up
      // (imports/api/common/growth.mjs JOINER_STEPS)
      joiner: 'growth.joiner',
    },
    // Library demand from the browser (server/library/demand-meteor.js): an item's page seen, its player started, its
    // link copied, its last step reached; counted once per person or browser, item, event and day, on every server
    libraryDemand: 'library.demand',
    // The consent page for an app connecting over OAuth (server/oauth/meteor.js)
    oauth: {
      describe: 'oauth.describe',
      decide: 'oauth.decide',
      // Profile → Developer: connected apps missing a default permission, and starting the consent that adds one
      needsAccess: 'oauth.needsAccess',
      updateAccess: 'oauth.updateAccess',
      // /device: device-code sign-in for the slatebox command (server/oauth/device.mjs)
      deviceDescribe: 'oauth.deviceDescribe',
      deviceDecide: 'oauth.deviceDecide',
      deviceOutcome: 'oauth.deviceOutcome',
    },
    apiTokens: {
      create: 'apiTokens.create',
      list: 'apiTokens.list',
      revoke: 'apiTokens.revoke',
    },
    // AI settings (server/actions/ai-*.mjs): read, change and test AI connections
    ai: {
      get: 'ai.get',
      update: 'ai.update',
      check: 'ai.check',
    },
    instance: {
      describe: 'instance.describe',
    },
    account: {
      get: 'account.get',
    },
    // About you (server/actions/profile.mjs): the person's own facts and personalization switches
    profile: {
      facts: {
        list: 'profile.facts.list',
        add: 'profile.facts.add',
        update: 'profile.facts.update',
        hide: 'profile.facts.hide',
        remove: 'profile.facts.remove',
        clear: 'profile.facts.clear',
      },
      settings: {
        get: 'profile.settings.get',
        set: 'profile.settings.set',
      },
      // Use <tool> to personalize (server/methods/profile-sources.js): the tools, a look around one, keeping what it proposed
      sources: {
        list: 'profile.sources.list',
        read: 'profile.sources.read',
        keep: 'profile.sources.keep',
      },
      // Learn from a data export (server/methods/profile-import.js): the uploads kept, reading one, keeping what it proposed
      import: {
        list: 'profile.import.list',
        read: 'profile.import.read',
        keep: 'profile.import.keep',
      },
    },
    // For you (server/actions/personal.mjs): ideas made for the person, from About you, and building one
    personal: {
      ideas: {
        list: 'personal.ideas.list',
        refresh: 'personal.ideas.refresh',
        dismiss: 'personal.ideas.dismiss',
        build: 'personal.ideas.build',
      },
    },
    // The start page (/new): its use-case interview's turns (server/start/meteor.js), and the tiles it makes (start.tiles.*)
    start: {
      interview: { turn: 'start.interview.turn' },
      // the conversation on a new slate opened from their own words: building its plan on that slate
      talk: { build: 'start.talk.build' },
      tiles: {
        list: 'start.tiles.list',
        rename: 'start.tiles.rename',
        remove: 'start.tiles.remove',
        build: 'start.tiles.build',
        rebuild: 'start.tiles.rebuild',
      },
    },
    // The interview in About you (server/methods/interview.js): the agent's turns, and keeping what it proposed
    interview: {
      start: 'interview.start',
      turn: 'interview.turn',
      keep: 'interview.keep',
    },
    // Talking with the agent (server/voice/meteor.js): a ticket for the voice socket, and whether a page offers voice
    voice: {
      open: 'voice.open',
      status: 'voice.status',
    },
    users: {
      createAnonymous: 'users.createAnonymous',
      // a guest who came by a shared link (server/methods/link-guest.js)
      createGuestFromLink: 'users.createGuestFromLink',
      // a guest who signed in brings the slates they made as the guest (server/methods/guest-handover.js)
      handOverGuest: 'users.handOverGuest',
      identify: 'users.identify',
      setCreditName: 'users.setCreditName',
      verificationMailAvailable: 'users.verificationMailAvailable',
      sendVerification: 'users.sendVerification',
      search: 'users.search',
      removeUnconfirmedAddress: 'users.removeUnconfirmedAddress',
      get: 'users.get',
      update: 'users.update',
      resetPassword: 'users.resetPassword',
      resendEnrollment: 'users.resendEnrollment',
      invite: 'users.invite',
      extractUserAndOrgNamesByResetToken:
        'users.extractUserAndOrgNamesByResetToken',
      changeRoles: 'users.changeRoles',
      changeEmail: 'users.changeEmail',
      delete: 'users.delete',
      getSlateAccessUrl: 'users.getSlateAccessUrl',
      getTokenByEmailForTesting: 'users.getTokenByEmailForTesting',
      allowedInPrivateBeta: 'users.allowedInPrivateBeta',
      isMasterUser: 'users.isMasterUser',
      generateSpecialUseLoginToken: 'users.generateSpecialUseLoginToken',
      attemptLoginWithLink: 'users.attemptLoginWithLink',
    },
    // Admin > Sign-in providers (server/social-signin): Google, GitHub and Microsoft's OAuth clients.
    signInProviders: {
      list: 'signInProviders.list',
      set: 'signInProviders.set',
      clear: 'signInProviders.clear',
    },
    // Passkeys (server/passkeys): sign in, add, list, rename and remove; a guest saves with one.
    passkeys: {
      available: 'passkeys.available',
      loginOptions: 'passkeys.loginOptions',
      registerOptions: 'passkeys.registerOptions',
      register: 'passkeys.register',
      claimOptions: 'passkeys.claimOptions',
      claim: 'passkeys.claim',
      list: 'passkeys.list',
      rename: 'passkeys.rename',
      remove: 'passkeys.remove',
      confirmOptions: 'passkeys.confirmOptions',
    },
    // Profile › Sign-in › Connected sign-ins (server/social-signin/connect.js): connect or remove Google,
    // GitHub or Microsoft on your own account, and "Confirm it's you" first.
    signInMethods: {
      list: 'signInMethods.list',
      start: 'signInMethods.start',
      finish: 'signInMethods.finish',
      merge: 'signInMethods.merge',
      disconnect: 'signInMethods.disconnect',
      confirm: 'signInMethods.confirm',
    },
    // Confirming an address, and what was on the account before (imports/api/common/confirm-address.mjs).
    confirmAddress: {
      look: 'confirmAddress.look',
      confirm: 'confirmAddress.confirm',
      passkeyOptions: 'confirmAddress.passkeyOptions',
      startProvider: 'confirmAddress.startProvider',
      setPassword: 'confirmAddress.setPassword',
      resendChange: 'confirmAddress.resendChange',
      cancelChange: 'confirmAddress.cancelChange',
      closeNotice: 'confirmAddress.closeNotice',
    },
    accountReview: {
      list: 'accountReview.list',
      decide: 'accountReview.decide',
      keepAll: 'accountReview.keepAll',
    },
    images: {
      getColors: 'images.getColors',
      removeImage: 'images.removeImage',
      search: 'images.search',
      // Whether this server has a picture search to offer a signed-in person (never a key).
      searchReady: 'images.searchReady',
    },
    colors: {
      buildColorPalette: 'colors.buildColorPalette',
    },
    iconPacks: {
      get: 'iconPacks.get',
      update: 'iconPacks.update',
      delete: 'iconPacks.delete',
      removeIcon: 'iconPacks.removeIcon',
    },
    // The signed-out "Create slate" first run (pages/FirstSlate.jsx, server/methods/first-slate.js).
    // a map of a public GitHub repository, as a slate of your own (server/repo-map, pages/MapCopy.jsx)
    repoMap: { copy: 'repoMap.copy', adminList: 'repoMap.admin.list', adminBlock: 'repoMap.admin.block' },
    firstSlate: {
      create: 'firstSlate.create',
      // their own words open a slate with them as its first note, and a conversation with the agent beside it
      open: 'firstSlate.open',
      shareSeen: 'firstSlate.shareSeen',
    },
    // A diagram opened from a link, kept (pages/DrawLink.jsx, server/methods/draw-link.js).
    drawLink: {
      keep: 'drawLink.keep',
    },
    // A teacher's first run (pages/EducatorStart.jsx, server/methods/educator-start.js): a class poll or a lesson slate.
    educatorStart: {
      create: 'educatorStart.create',
    },
    slates: {
      update: 'slates.update',
      generateShareId: 'slates.generateShareId',
      getEmbedCode: 'slates.getEmbedCode',
      open: 'slates.open',
      scale: 'slates.scale',
      translate: 'slates.translate',
      remove: 'slates.remove',
      createSnapshot: 'slates.createSnapshot',
      getSnapshots: 'slates.getSnapshots',
      // nested-slate navigation: the trail above a slate and its linked slates; a slate's parent
      trail: 'trail.get',
      // the same answer for someone signed out (trail.get needs a session)
      trailVisitor: 'trail.visitor',
      setParent: 'trail.setParent',
    },
    slateAccess: {
      get: 'slateAccess.get',
      configureLink: 'slateAccess.configureLink',
      configureMember: 'slateAccess.configureMember',
      // whether people who only view a public slate may make their own copy (options.allowCopy; viewer-copy.mjs)
      setCopy: 'slateAccess.setCopy',
      recipients: 'slateAccess.recipients',
      // who else opens a slate through its project, for its owner (server/sharing/project-reach.mjs)
      projectReach: 'slateAccess.projectReach',
      // a protected invitation link: what stands at it, and entering its password (server/link-protection)
      linkGate: 'slateAccess.linkGate',
      unlockLink: 'slateAccess.unlockLink',
    },
    chatWoot: {
      identifyUser: 'chatWoot.identifyUser',
    },
    nounProject: {
      get: 'nounProject.get',
    },
    collaborators: {
      init: 'collaborators.init',
      refresh: 'collaborators.refresh',
    },
    utils: {
      base64StringFromRemoteUrl: 'utils.base64StringFromRemoteUrl',
      getCloudLink: 'utils.getCloudLink',
      urlExists: 'utils.urlExists',
    },
    wallet: {
      quote: 'wallet.quote',
      createTopUp: 'wallet.createTopUp',
      confirmTopUp: 'wallet.confirmTopUp',
      refund: 'wallet.refund',
      charges: 'wallet.charges',
    },
    pro: {
      checkout: 'pro.checkout',
      confirm: 'pro.confirm',
      // the Welcome's optional password for a guest who just paid (server/pro-claim.mjs)
      setPassword: 'pro.setPassword',
      portal: 'pro.portal',
      refresh: 'pro.refresh',
      // managed in the pay sheet (server/pro-manage.mjs)
      preview: 'pro.preview',
      switchInterval: 'pro.switchInterval',
      renewal: 'pro.renewal',
      cardSession: 'pro.cardSession',
      cardConfirm: 'pro.cardConfirm',
      actionSecret: 'pro.actionSecret',
      invoices: 'pro.invoices',
      // the note after a closed Get Pro sheet (server/pro-nudge.mjs): closed, due, not now
      sheetClosed: 'pro.sheetClosed',
      nudge: 'pro.nudge',
      nudgeOff: 'pro.nudgeOff',
    },
    // Slatebox Business bought in the app for a team (server/methods/business.js)
    business: {
      offer: 'business.offer',
      // Business's prices for anyone, a guest or someone signed out included (the team page's sign-up wall, growth tick 64)
      prices: 'business.prices',
      checkout: 'business.checkout',
      confirm: 'business.confirm',
      renewal: 'business.renewal',
      portal: 'business.portal',
    },
    meter: {
      summary: 'meter.summary',
      adminSummary: 'meter.adminSummary',
      setBudget: 'meter.setBudget',
      setFreeStopped: 'meter.setFreeStopped',
      // the free agent allowance (server/metering/agent-allowance.mjs): a person's (or guest's) today, and the admin's
      agentAllowance: 'meter.agentAllowance',
      // what Slatebox Pro brings here, for anyone (a guest's pay sheet): { credits } or null
      proOffer: 'meter.proOffer',
      agentAllowanceAdmin: 'meter.agentAllowanceAdmin',
      setAgentAllowance: 'meter.setAgentAllowance',
      // Slatebox staff (server/metering/staff.mjs): the staff domains and monthly safety cap, for administrators
      staffAdmin: 'meter.staffAdmin',
      setStaff: 'meter.setStaff',
    },
    keys: {
      save: 'keys.save',
      remove: 'keys.remove',
      list: 'keys.list',
    },
    // being in more than one team (server/teams)
    teams: {
      mine: 'teams.mine',
      switch: 'teams.switch',
      accept: 'teams.accept',
      decline: 'teams.decline',
      leave: 'teams.leave',
    },
    // Team from a shared slate (server/teams/from-slate-core.mjs): the owner's one-time card, and adding the people
    // live on a slate to the owner's team and a project (registry actions team.togetherCard and team.fromSlate)
    team: {
      togetherCard: 'team.togetherCard',
      fromSlate: 'team.fromSlate',
    },
    organizations: {
      create: 'organizations.create',
      trackGuest: 'organizations.trackGuest',
      getCancellationImplications: 'organizations.getCancellationImplications',
      delete: 'organizations.delete',
      get: 'organizations.get',
    },
    // A browser whose session the server ended asks whether that account is gone, to forget what it keeps of it (server/offline-device)
    offlineDevice: {
      accountGone: 'offlineDevice.accountGone',
    },
    // Request to join a team (server/join-requests): ask, and its owner and admins answer in Manage team
    joinRequests: {
      request: 'joinRequests.request',
      list: 'joinRequests.list',
      decide: 'joinRequests.decide',
      setOpen: 'joinRequests.setOpen',
    },
    // A Living architecture slate opened from its GitHub page (server/join-requests/architecture.js)
    architecturePublic: {
      view: 'architecturePublic.view',
      event: 'architecturePublic.event',
    },
    comments: {
      // The drawer's save of your own comment's words and whom it names.
      saveOwn: 'comments.saveOwn',
      // A deleted comment note takes its comments with it (resolve and remove are registry actions).
      removeForDeletedNote: 'comments.removeForDeletedNote',
    },
    messages: {
      recreateMessagesForComment: 'messages.recreateMessagesForComment',
      // The comment drawer's "@" list: who in it cannot read this slate's comments
      mentionAccess: 'messages.mentionAccess',
      // The bell's "Mark all as read": every unread notification of the caller's, in one write
      markAllRead: 'messages.markAllRead',
      // A server administrator sends one person a priority message: a dialog they see once (priority-messages.mjs)
      sendPriority: 'messages.sendPriority',
      // Admin › Messages: send one to everyone, a team or one person (confirm), and the sent list with read counts
      priority: {
        send: 'messages.priority.send',
        sent: 'messages.priority.sent',
      },
    },
    daily: {
      join: 'daily.join',
      leave: 'daily.leave',
      useVideo: 'daily.useVideo',
    },
    openai: {
      chat: 'openai.chat',
      welcome: 'openai.welcome',
      routeSlateMessage: 'openai.routeSlateMessage',
      operationCompleted: 'openai.operationCompleted',
      fetchOriginalPrompt: 'openai.fetchOriginalPrompt',
      deleteAIContent: 'openai.deleteAIContent',
    },
    presentations: {
      analyze: 'presentations.analyze',
      forPlayer: 'presentations.forPlayer',
      publish: 'presentations.publish',
      unpublish: 'presentations.unpublish',
      stillShown: 'presentations.stillShown',
      publishAgain: 'presentations.publishAgain',
      updateLinks: 'presentations.updateLinks',
      update: 'presentations.update',
      load: 'presentations.load',
    },
    stabilityai: {
      generate: 'stabilityai.generate',
    },
    organizationSettings: {
      save: 'organizationSettings.save',
      get: 'organizationSettings.get',
      getAll: 'organizationSettings.getAll',
      getByQuery: 'organizationSettings.getByQuery',
      remove: 'organizationSettings.remove',
      deletePreset: 'organizationSettings.deletePreset',
    },
    invites: {
      // ... existing code ...
    },
  },
  organizationSettings: {
    keys: {
      FAVICON_URL: 'faviconUrl',
      BRANDING_PRESETS: 'brandingPresets',
      PRESENTATION_MENU_BG_COLOR: 'presentationMenuBgColor',
      PRESENTATION_CONTROLS_COLOR: 'presentationControlsColor',
    },
  },
  publications: {
    users: {
      me: 'me',
    },
    collaboration: 'collaboration',
    collaborators: {
      seat: 'collaborators.seat',
    },
    mySlates: 'slates',
    shareableSlate: 'shareableSlate',
    tags: 'tags',
    messages: 'messages',
    comments: 'comments',
    organizations: 'organizations',
    orgUsers: 'orgUsers',
    orgUsersForGuest: 'orgUsersForGuest',
    claims: 'claims',
    slateAccess: 'slateAccess',
    permissions: 'permissions',
    templates: 'templates',
    approvalRequests: 'approvalRequests',
    iconPacks: 'iconPacks',
    aiContent: 'aiContent',
    slateOperationRuns: 'slateOperationRuns',
    transcripts: 'transcripts,',
    organizationSettings: 'organizationSettings',
    // the drives a person has a role in, with their folders (server/projects/meteor.js)
    projects: 'projects',
  },
  messageTypes: {
    system: 'system',
    chat: 'chat',
    ai: 'ai',
  },
  messageActionTypes: {
    slate: 'slate',
    modal: 'modal',
    // A page of the app (its path in action.url), such as My library for a review decision.
    link: 'link',
  },
  slateAccessPermissions: {
    none: { id: 'NONE', description: 'no access' },
    read: { id: 'READ', description: 'read' },
    comment: { id: 'COMMENT', description: 'comment' },
    edit: { id: 'EDIT', description: 'edit' },
  },
  claims: {
    uberMensch: {
      _id: 'uberMensch',
      label: 'Is Uber Alles',
      description: 'Access to truly do everything',
      bound: ['*'],
    },
    admin: {
      _id: 'admin',
      label: 'Is Admin',
      description:
        'Access to do everything - full access to all slates and users.',
      bound: ['*'],
    },
    canViewUsers: {
      _id: 'canViewUsers',
      label: 'View Team Members',
      description: 'Read-only access to view other team members',
    },
    canEditUsers: {
      _id: 'canEditUsers',
      label: 'Edit Team Members',
      description: 'Edit other team members, including role assignment.',
      bound: ['canViewUsers'],
    },
    canAddUsers: {
      _id: 'canAddUsers',
      label: 'Invite New Team Members',
      description: 'Send email invites to invite other team members',
      bound: ['canViewUsers'],
    },
    canRemoveUsers: {
      _id: 'canRemoveUsers',
      label: 'Remove Team Members',
      description: 'Remove team members',
      bound: ['canViewUsers'],
    },
    // canViewSlates: { _id: "canViewSlates", label: "View Team Slates", description: "Read-only access to all member slates" },
    // canEditSlates: { _id: "canEditSlates", label: "Edit Team Slates", description: "Edit access to all member slates", bound: ["canViewSlates"] },
    canAddSlates: {
      _id: 'canAddSlates',
      label: 'Create Team Slates',
      description: 'Create new slates on behalf of other members',
      bound: ['canViewSlates'],
    },
    canCopyTeamSlates: {
      _id: 'canCopyTeamSlates',
      description: 'Can copy a team slate for their own use',
      label: 'Copy Team Slates',
      bound: ['canViewSlates'],
    },
    // canRemoveSlates: { _id: "canRemoveSlates", label: "Remove Team Slates", description: "Remove team member slates", bound: ["canViewSlates"] },
    canRemoveComments: {
      _id: 'canRemoveComments',
      label: 'Remove comments from slates',
      description: 'Remove slate comments',
      bound: ['canRemoveComments'],
    },
  },
}

export default CONSTANTS
