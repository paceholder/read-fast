// Copyright (c) 2026 Dimitry Pinaev. SPDX-License-Identifier: MIT
// Synthetic prose used to generate the PDF fixtures (see build-fixtures.mjs).
// Tests compare extracted text against these paragraphs, so keep them in sync
// and re-run `node test/fixtures/build-fixtures.mjs` after editing.

export const SINGLE_TITLE = 'The Quiet Work of Lighthouse Keepers';

export const SINGLE_PARAS = [
  'For most of the nineteenth century, the lighthouse keeper was a figure of extraordinary patience. Each evening he climbed the spiral staircase, trimmed the wick, polished the lens and wrote a short entry in the logbook before the long watch began.',
  'The logbooks themselves are a remarkable source of information about coastal weather. Keepers recorded wind direction, visibility and the passage of ships with a regularity that modern historians find both comforting and occasionally comic, since many entries simply read "fog, fog, fog" for weeks at a time.',
  'Responsibilities extended well beyond the lamp. A keeper maintained the fog bell, repaired the boathouse, kept a vegetable garden alive in salty soil and, in many stations, rowed out to rescue fishermen whose boats had been caught by sudden squalls near the reef.',
  'Families often lived at the station, and children learned navigation and signalling long before they learned arithmetic. Their schooling arrived by boat once a fortnight, weather permitting, in the form of a travelling teacher who carried slates, chalk and a comprehensive collection of well-thumbed primers.',
  'Isolation shaped every routine. Supplies were counted carefully, letters were read aloud more than once, and the arrival of a supply tender became a celebration that interrupted the otherwise unchanging rhythm of the calendar.',
  'Technological change came slowly and then all at once. Clockwork rotation mechanisms replaced hand cranking, paraffin replaced whale oil, and eventually electrical lamps made the old trimming routines unnecessary for all but the most remote stations.',
  'Automation was the final chapter. By the late twentieth century most stations were monitored remotely, and the keepers departed with their logbooks, leaving behind empty cottages, rusting winches and a reputation for quiet competence that still lingers along the coast.',
  'Today volunteers maintain several of the old towers as museums. Visitors climb the same staircases, peer through the same photographic exhibitions of storms and shipwrecks, and try to imagine the extraordinarily patient people who once kept the light burning through every night of the year.',
  'Historians continue to argue about how representative the surviving accounts are. Diaries were written by the literate and the reflective, which means that the experiences of many assistant keepers, cooks and labourers survive only as names in payroll ledgers and inspection reports.',
  'Even so, the documentary record is unusually rich. Inspection reports describe the condition of every lamp, every pane of glass and every bucket of whitewash, and their dry administrative language occasionally gives way to unexpected praise for a station kept in exemplary order.',
  'One inspector wrote that a particular tower was so clean that he could have eaten his lunch from the floor of the lantern room. He did not, the report adds, because the keeper had already prepared a perfectly good lunch in the kitchen below.',
  'Such small details make the archive feel human. They remind us that behind the steady beam there was always someone awake, listening to the wind and waiting for the dawn.',
];

// A paragraph with forced line breaks (<br>) after hyphens, to test the
// dehyphenation rule deterministically. html → expected.
export const HYPHEN_PARA = {
  html: 'The results were extra-<br>ordinary, according to a well-<br>known survey of state-of-the-<br>art equipment used by Anglo-<br>Saxon and Franco-<br>Prussian navies alike.',
  expected: 'The results were extraordinary, according to a well-known survey of state-of-the-art equipment used by Anglo-Saxon and Franco-Prussian navies alike.',
};

export const COLUMNS_TITLE = 'Notes on the Behaviour of Honey Bees';

export const COLUMNS_PARAS = [
  'A honey bee colony behaves less like a crowd of individuals and more like a single distributed organism. Thousands of workers coordinate foraging, building and defence without any central planner, relying instead on simple local signals exchanged many times a minute.',
  'The most famous of these signals is the waggle dance. A returning forager walks a figure-eight pattern on the vertical comb, and the angle of the straight run relative to gravity encodes the direction of the food source relative to the sun.',
  'The duration of the waggle run encodes distance. Longer runs mean more distant flowers, and observers have shown that recruits who follow a dance search close to the indicated location even when the dancer is moved to a new hive.',
  'Not every dance is equally persuasive. Foragers that found richer nectar dance longer and with more circuits, so the colony gradually shifts its effort toward the best patches without any bee ever comparing the options directly.',
  'Temperature regulation is another collective achievement. On cold nights workers cluster around the brood and shiver their flight muscles to generate heat, while on hot days they spread water droplets and fan their wings to cool the comb by evaporation.',
  'Swarming offers a glimpse of collective decision making at its most dramatic. When a colony divides, scouts inspect possible nest sites and advertise them with dances, and the swarm departs only when one site has attracted a quorum of supporters.',
  'Researchers have compared this process to the way neurons in a brain accumulate evidence before a choice. Both systems seem to balance speed against accuracy by adjusting how much support an option needs before the group commits.',
  'Beekeepers have long exploited these behaviours. Movable frames, smoke and carefully timed inspections all depend on understanding how the colony reacts to disturbance, and a calm beekeeper usually produces a calm hive.',
  'Modern threats include parasitic mites, pesticides and the loss of flowering meadows. Each pressure alone might be survivable, but together they strain the colony in ways that are still being untangled by entomologists around the world.',
  'Despite these difficulties, honey bees remain one of the best studied insects on the planet. Every new experiment seems to reveal another layer of subtle coordination hidden inside what looks, from the outside, like simple buzzing.',
  'Wild pollinators deserve the same attention. Bumblebees, solitary bees and hoverflies pollinate many crops more efficiently than honey bees, and protecting their habitats benefits farmers and gardeners alike.',
  'The lesson of the hive is therefore broader than it first appears. Healthy ecosystems, like healthy colonies, depend on many small contributions that are easy to overlook until they begin to disappear.',
];
