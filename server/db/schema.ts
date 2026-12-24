import { sql } from 'drizzle-orm'
import { check, index, integer, primaryKey, sqliteTable, text, unique } from 'drizzle-orm/sqlite-core'
import { ACHIEVEMENT_IDS } from '../../shared/utils/achievements'
import { ROUND_ENDS } from '../../shared/utils/elements'
import { FLOOR_COUNT } from '../../shared/utils/floors'
import { GENDERS } from '../../shared/utils/genders'
import { GIFT_IDS } from '../../shared/utils/gifts'
import { ITEM_IDS } from '../../shared/utils/items'
import { CHEST_STATES, SPELL_FACES, SPELL_IDS } from '../../shared/utils/spells'
import { TEAM_IDS } from '../../shared/utils/teams'
import type { AchievementId } from '../../shared/utils/achievements'

/**
 * Discord IDs allowed to sign up. Filled manually (admin UI or raw SQL).
 * No row here, no account created. See specs/anti-triche.md.
 */
export const whitelist = sqliteTable('whitelist', {
  discordId: text('discord_id').primaryKey(),
  /**
   * L'équipe que le joueur aura en arrivant. Choisie au moment où l'admin
   * autorise l'ID, obligatoirement (l'API la refuse absente) : c'est le seul
   * instant où l'on sait pourquoi on l'invite, et décider là évite d'avoir à y
   * repenser à sa première connexion. La colonne reste nullable pour les
   * invitations d'avant la règle, que la remise à zéro emportera.
   *
   * Elle ne sert qu'une fois, à la création du compte. Ensuite c'est la fiche
   * joueur qui fait foi : rééditer la whitelist ne déplace personne, sinon elle
   * défarait en silence ce que l'admin a décidé après coup.
   * Voir specs/equipes.md.
   */
  team: text('team', { enum: TEAM_IDS }),
  createdAt: integer('created_at', { mode: 'timestamp' })
    .notNull()
    .default(sql`(unixepoch())`),
})

/**
 * A player and their game state (current floor, lives). Game state lives in the
 * database, never in a client session. See specs/architecture.md.
 */
export const users = sqliteTable('users', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  discordId: text('discord_id').notNull().unique(),
  username: text('username').notNull(),
  email: text('email'),
  /**
   * Le hash d'avatar Discord, resynchronisé à chaque connexion. Null tant que le
   * joueur ne s'est pas reconnecté depuis l'ajout de la colonne, ou s'il n'a pas
   * d'avatar : l'affichage retombe alors sur l'avatar Discord par défaut.
   */
  avatar: text('avatar'),
  isAdmin: integer('is_admin', { mode: 'boolean' }).notNull().default(false),
  /**
   * Un joueur créé par l'admin pour éprouver le jeu, sans compte Discord
   * derrière. Il joue une vraie partie — mêmes règles, mêmes tables — mais dans
   * un monde scellé : il n'apparaît ni dans les fiches joueurs, ni dans le
   * tirage des cibles d'un vrai lanceur. Voir specs/admin.md#joueurs-test.
   */
  isTest: integer('is_test', { mode: 'boolean' }).notNull().default(false),
  /**
   * L'équipe du joueur, assignée à la main par l'admin. Null tant qu'il n'en a
   * pas : l'appartenance est facultative, l'admin lui-même n'en a pas. Elle ne
   * sert qu'à dériver allié ou ennemi au moment d'un lancer — la relation, elle,
   * ne se stocke jamais. Voir specs/equipes.md.
   */
  team: text('team', { enum: TEAM_IDS }),
  /**
   * Ce que le joueur a répondu à L'Inconnu, à l'introduction. Null tant qu'il
   * n'a pas répondu. Rien ne le lit encore : il servira plus tard. Voir
   * specs/spec.md (glossaire, « Genre »).
   */
  gender: text('gender', { enum: GENDERS }),
  /**
   * Le nom que le joueur se donne à l'introduction, null tant qu'il ne l'a pas
   * donné. Voir server/utils/names.ts.
   */
  adventurerName: text('adventurer_name'),
  /**
   * Quand le joueur a fini l'introduction. Null tant qu'il ne l'a pas finie :
   * elle lui est alors rejouée à chaque connexion. Voir specs/spec.md
   * (glossaire, « Introduction »).
   */
  introDoneAt: integer('intro_done_at', { mode: 'timestamp' }),
  /**
   * Quand le joueur a vu la leçon du camp, celle que Michel donne à sa première
   * arrivée. Null tant qu'il ne l'a pas finie : elle se joue alors à chaque
   * passage au camp. Une colonne par leçon. Voir specs/spec.md (glossaire,
   * « Leçon ») et specs/ecrans.md#leçons-de-michel.
   */
  campLessonAt: integer('camp_lesson_at', { mode: 'timestamp' }),
  /** Quand le joueur a vu la leçon de la chute, au premier retour au camp après sa dernière vie. Comme campLessonAt. */
  fallLessonAt: integer('fall_lesson_at', { mode: 'timestamp' }),
  /** Quand le joueur a vu la leçon du rattrapage, la première attente échue. Comme campLessonAt. */
  recoveryLessonAt: integer('recovery_lesson_at', { mode: 'timestamp' }),
  /** Quand le joueur a vu la leçon du Grimoire, la visite du camp qui suit son premier sort. Comme campLessonAt. */
  spellbookLessonAt: integer('spellbook_lesson_at', { mode: 'timestamp' }),
  /** Quand le joueur a vu la leçon de la Plume de copiste, la visite du camp qui suit son obtention. Comme campLessonAt. */
  quillLessonAt: integer('quill_lesson_at', { mode: 'timestamp' }),
  /** Quand le joueur a vu la leçon de la Boule de cristal, la visite du camp qui suit son obtention. Comme campLessonAt. */
  crystalBallLessonAt: integer('crystal_ball_lesson_at', { mode: 'timestamp' }),
  /** Quand le joueur a vu la leçon du Filet à sangsues, la visite du camp qui suit son obtention. Comme campLessonAt. */
  leechNetLessonAt: integer('leech_net_lesson_at', { mode: 'timestamp' }),
  /** Quand le joueur a vu la leçon de la question loot, sur la première servie. Comme campLessonAt. */
  lootLessonAt: integer('loot_lesson_at', { mode: 'timestamp' }),
  /** Quand le joueur a répondu à Michel, au premier clic sur Manger le Champignon appétissant. Comme campLessonAt. */
  mushroomLessonAt: integer('mushroom_lesson_at', { mode: 'timestamp' }),
  /** Quand le joueur a lu le commentaire de Michel sur son premier repas. */
  mushroomEatenLessonAt: integer('mushroom_eaten_lesson_at', { mode: 'timestamp' }),
  currentFloor: integer('current_floor').notNull().default(1),
  lives: integer('lives').notNull().default(3),
  /**
   * Les vies dues par des contestations acceptées pendant l'attente : mises de
   * côté, elles s'ajoutent aux vies pleines de la tentative suivante, puis
   * retombent à zéro. Voir specs/validation.md#effet-sur-le-joueur.
   */
  divineJustice: integer('divine_justice').notNull().default(0),
  /**
   * Les cœurs dorés de la tentative en cours : ceux que la Justice divine a
   * ajoutés aux vies pleines. Ils restent affichés, grisés, quand on les perd.
   * Remis à ce que la tentative suivante en reçoit, à son ouverture.
   */
  divineHearts: integer('divine_hearts').notNull().default(0),
  /** When the cooldown ends. Null outside a cooldown. The phase derives from it. */
  cooldownUntil: integer('cooldown_until', { mode: 'timestamp' }),
  /**
   * Quand l'attente a commencé. Null hors attente.
   *
   * L'échéance ne suffit plus à la décrire depuis que Répit la déplace : c'est
   * de ce début-là qu'elle se recalcule à chaque lancer, pour que deux Répit
   * divisent la durée d'origine par quatre plutôt que de grignoter ce qu'il
   * reste. Il identifie aussi l'attente auprès des effets, là où l'échéance,
   * mouvante, ne le peut plus. Voir specs/bonus.md#catalogue.
   */
  cooldownStartedAt: integer('cooldown_started_at', { mode: 'timestamp' }),
  /**
   * Ce que cette attente-ci dure, avant qu'aucun Répit ne la touche. Null hors
   * attente.
   *
   * Portée et non relue dans le jeu de règles, parce qu'elles ne durent pas
   * toutes pareil : une dernière vie perdue en ouvre une de six heures, un
   * rattrapage entièrement manqué une de quatre. Recalculer depuis la première
   * rallongerait la seconde au lieu de l'écourter.
   * Voir specs/mecanique.md#règles-chiffrées.
   */
  cooldownBaseMs: integer('cooldown_base_ms'),
  /**
   * Où le joueur en est du deck de son étage : le rang de la dernière question
   * qui lui a été servie. Remis à zéro en franchissant le palier.
   *
   * Porté par le joueur et non déduit de sa réservation : un rattrapage écrase
   * celle-ci avec une question du Pool Échecs, dont le rang n'a rien à voir avec
   * l'ascension. Voir specs/mecanique.md#ascension.
   */
  floorCursor: integer('floor_cursor').notNull().default(0),
  /**
   * Questions vues à l'étage courant, portées plutôt que comptées. Remis à zéro
   * en franchissant le palier.
   *
   * Le décompte se lisait par un `count(*)` sur les questions vues, à chaque
   * lecture d'état : la base facture les lignes lues, et un étage de mille
   * questions en coûtait jusqu'à mille pour en servir une. Ce nombre-là voyage
   * maintenant avec le joueur, et s'écrit dans le même lot que la question vue
   * qui le fait bouger. Voir specs/mecanique.md#ascension.
   */
  floorSeen: integer('floor_seen').notNull().default(0),
  /**
   * Questions vues depuis le début de la tentative en cours. Même raison d'être
   * que `floorSeen` : porté, jamais compté. Remis à zéro à l'ouverture d'une
   * tentative.
   */
  attemptSeen: integer('attempt_seen').notNull().default(0),
  /**
   * Début de la tentative en cours — repoussé chaque fois que les vies
   * reviennent. C'est lui qui dit quelles erreurs sont encore contestables.
   *
   * Défaut à l'époque zéro, et non à maintenant : SQLite refuse d'ajouter une
   * colonne NOT NULL dont le défaut n'est pas constant, donc la migration ne
   * s'appliquerait sur aucune base existante. Une tentative ouverte « depuis
   * toujours » dit la même chose pour un joueur qui commence — il n'a pas
   * d'erreur antérieure. Voir specs/validation.md#contestation.
   */
  attemptStartedAt: integer('attempt_started_at', { mode: 'timestamp' })
    .notNull()
    .default(sql`0`),
  /**
   * Bonnes réponses d'affilée dans la tentative en cours, sans qu'aucune vie ait
   * été perdue. Remis à zéro par une erreur, par un Mimic, et par l'ouverture
   * d'une tentative.
   *
   * C'est aussi lui qui prouve l'étage sans faute : l'atteindre sur la taille de
   * l'étage au moment du palier ne peut arriver qu'en une seule traite, puisque
   * tout ce qui coupe l'étage le remet à zéro. Un second champ pour le dire
   * pourrait le contredire. Voir specs/succes.md#étage-sans-faute.
   */
  streak: integer('streak').notNull().default(0),
  /**
   * Les PV du boss du combat en cours. Null hors combat : avant le premier, et
   * dès la défaite, qui rend le joueur au camp. Zéro, le boss est battu : au
   * dernier étage la partie s'arrête là, ailleurs « Continuer » franchit le
   * palier et l'efface. Voir specs/boss.md.
   */
  bossHp: integer('boss_hp'),
  /**
   * Combien de combats le joueur a ouverts contre le boss de son étage. Remis à
   * zéro au franchissement du palier, comme `floorCursor`. Voir specs/boss.md.
   */
  bossAttemptNumber: integer('boss_attempt_number').notNull().default(0),
  /**
   * Le joueur a ouvert la porte du boss de son étage (`openDoor`) : il la
   * retrouve ouverte, d'un combat à l'autre. Remis à faux au franchissement du
   * palier. Voir specs/boss.md#arriver-devant-la-porte.
   */
  doorOpened: integer('door_opened', { mode: 'boolean' }).notNull().default(false),
  /**
   * Où se tient le joueur pendant la porte du boss (`doorSpot`) : devant elle,
   * ou au camp après « Redescendre ». Pas une phase : la phase reste `bossDoor`.
   * Remis devant la porte au franchissement du palier.
   * Voir specs/boss.md#attendre-au-camp.
   */
  doorSpot: text('door_spot', { enum: ['door', 'camp'] }).notNull().default('door'),
  /**
   * Questions vues depuis la dernière remise à zéro du joueur, tous étages et
   * toutes tentatives confondus. Ne redescend jamais d'ici là.
   *
   * Porté plutôt que compté, pour la raison qui vaut à `floorSeen`. Et il ne se
   * déduit pas des questions vues : celles-ci ne gardent qu'une ligne par
   * question, jusqu'à la remise à zéro.
   */
  seenTotal: integer('seen_total').notNull().default(0),
  /**
   * Questions loot passées depuis la dernière remise à zéro, et celles réussies
   * (le coffre s'est ouvert). Une statistique pour l'admin, jamais relue par le
   * jeu : le statut de question loot, lui, se dérive toujours de `floorSeen`.
   * Ne se déduit pas après coup : le seuil a changé, et une contestation
   * acceptée rend juste une question sans rendre son coffre.
   * Voir specs/admin.md#gestion-des-joueurs.
   */
  chestsOffered: integer('chests_offered').notNull().default(0),
  chestsOpened: integer('chests_opened').notNull().default(0),
  /**
   * Le dernier **jour joué** : une question ou une épreuve de boss résolue, en
   * `YYYY-MM-DD` et au fuseau Europe/Paris — celui que les écrans utilisent
   * déjà, voir utils/date.ts et server/utils/playedDays.ts.
   *
   * Une date en texte plutôt qu'un horodatage : ce qu'on compare est un jour, et
   * le stocker sous la forme où on le compare évite de rejouer le découpage à
   * chaque lecture. Voir specs/succes.md#assiduité.
   */
  lastPlayedDay: text('last_played_day'),
  /** Jours joués distincts. */
  daysPlayed: integer('days_played').notNull().default(0),
  /** Jours joués qui se suivent, le dernier compris. */
  playStreak: integer('play_streak').notNull().default(0),
  /**
   * Ce qu'a donné le dernier coffre ouvert : un sort ou un Mimic. Null tant que
   * le joueur n'en a ouvert aucun.
   *
   * Porté parce que rien d'autre ne le garde : la réservation ne tient qu'une
   * question, et un sort lancé quitte la poche. Le Mimic n'attaque qu'après
   * un sort — jamais sur le premier coffre, jamais deux fois d'affilée.
   * Voir specs/bonus.md#coffre-et-mimic.
   */
  lastChest: text('last_chest', { enum: ['spell', 'mimic'] }),
  /**
   * Quand le joueur a mangé son dernier Champignon appétissant : un autre
   * repousse 7 jours glissants plus tard. Null : aucun depuis la dernière remise
   * à zéro, il pousse dès le premier camp. Voir specs/champignon.md.
   */
  mushroomEatenAt: integer('mushroom_eaten_at', { mode: 'timestamp' }),
  /** Intoxiqué : du repas au retour au camp. Voir specs/champignon.md. */
  intoxicated: integer('intoxicated', { mode: 'boolean' }).notNull().default(false),
  /**
   * Les succès déjà acquis, portés plutôt que relus.
   *
   * La table `achievements` reste la source : elle seule les date, et c'est
   * elle que la page Succès lit. Ceci en est le double, tenu par `unlock()`
   * dans le même lot que l'écriture qui le fait bouger.
   *
   * Il existe parce que les fonctions de décision rendent des **seuils
   * atteints** : elles redisent à chaque réponse tout ce qui est déjà gagné, et
   * il faut donc le retrancher avant d'écrire. Le retranchement se faisait sur
   * une lecture de la table, à chaque requête de jeu — une ligne par succès
   * acquis, facturée jusque sur les requêtes qui n'attribuent rien. Ce
   * palmarès-là voyage maintenant avec le joueur, dont la ligne est de toute
   * façon lue. Même raison d'être que `floorSeen` et `seenTotal`.
   * Voir server/utils/achievements.ts.
   *
   * Un tableau JSON et non un masque de bits : les identifiants se dérivent de
   * paliers, donc un palier inséré au milieu décalerait tout un masque
   * positionnel, en silence.
   */
  achievementsHeld: text('achievements_held', { mode: 'json' })
    .$type<AchievementId[]>()
    .notNull()
    // Constant, comme SQLite l'exige d'une colonne NOT NULL ajoutée à une table
    // qui porte déjà des lignes.
    .default(sql`'[]'`),
  createdAt: integer('created_at', { mode: 'timestamp' })
    .notNull()
    .default(sql`(unixepoch())`),
})

/**
 * A question of the shared deck. `floor` says where the question sits, nothing
 * more: the import deals questions across the six floors at random, so the floors
 * are equivalent and no difficulty is carried anywhere. See specs/spec.md.
 *
 * `answerLabel` is what the player is shown on failure ("FLEMING (Alexander)");
 * it is never matched against. Matching goes through `acceptedAnswers`.
 */
export const questions = sqliteTable('questions', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  statement: text('statement').notNull(),
  answerLabel: text('answer_label').notNull(),
  floor: integer('floor').notNull(),
  /**
   * La place de la question dans l'ordre de son étage, écrite une fois à
   * l'import. Le deck a un ordre, le même pour tous : servir la question
   * suivante est un saut dans l'index plutôt qu'un parcours de tout l'étage.
   * Voir specs/mecanique.md#ascension.
   */
  rank: integer('rank').notNull().default(0),
  createdAt: integer('created_at', { mode: 'timestamp' })
    .notNull()
    .default(sql`(unixepoch())`),
}, table => [
  check('questions_floor_range', sql`${table.floor} BETWEEN 1 AND ${sql.raw(String(FLOOR_COUNT))}`),
  // L'ordre du deck : c'est cet index qui rend le tirage constant, et l'unicité
  // qui garantit qu'aucun rang ne se dédouble sous les joueurs.
  unique('questions_floor_rank').on(table.floor, table.rank),
])

/**
 * Every wording that validates a question — none is privileged, the typo tolerance
 * applies to each. One row per answer so accepting a dispute is a single insert and
 * the admin CRUD can address one. See specs/validation.md.
 */
export const acceptedAnswers = sqliteTable('accepted_answers', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  questionId: text('question_id')
    .notNull()
    .references(() => questions.id, { onDelete: 'cascade' }),
  text: text('text').notNull(),
}, table => [index('accepted_answers_question_idx').on(table.questionId)])

/**
 * Themes a question belongs to. `name` holds the code (`HISTOIRE`), the label lives in
 * shared/utils/categories.ts. Seeded by the import.
 */
export const categories = sqliteTable('categories', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull().unique(),
})

export const questionCategories = sqliteTable('question_categories', {
  questionId: text('question_id')
    .notNull()
    .references(() => questions.id, { onDelete: 'cascade' }),
  categoryId: integer('category_id')
    .notNull()
    .references(() => categories.id, { onDelete: 'cascade' }),
}, table => [
  primaryKey({ columns: [table.questionId, table.categoryId] }),
  index('question_categories_category_idx').on(table.categoryId),
])

/**
 * A question resolved in ascent, right or wrong. The only unit of progress:
 * it is the count of seen questions that ends a floor and the game.
 */
export const seenQuestions = sqliteTable('seen_questions', {
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  questionId: text('question_id')
    .notNull()
    .references(() => questions.id, { onDelete: 'cascade' }),
  /** The floor it was seen on — a floor's progress is read without joining. */
  floor: integer('floor').notNull(),
  correct: integer('correct', { mode: 'boolean' }).notNull(),
  /**
   * Ce que le joueur avait répondu. Conservé au-delà de la réservation : c'est
   * la pièce que l'admin arbitre quand la question est contestée, et elle doit
   * survivre au passage à la question suivante.
   */
  submittedAnswer: text('submitted_answer'),
  /**
   * Ses échecs de rattrapage, cumulés : c'est eux qui font une Sangsue. Ici et
   * non au Pool Échecs, dont la ligne part à la sortie du pool et au palier,
   * quand la Sangsue reste. Voir specs/spec.md (glossaire, « Sangsue »).
   */
  recoveryFailures: integer('recovery_failures').notNull().default(0),
  seenAt: integer('seen_at', { mode: 'timestamp' })
    .notNull()
    .default(sql`(unixepoch())`),
}, table => [
  primaryKey({ columns: [table.userId, table.questionId] }),
  index('seen_questions_user_floor_idx').on(table.userId, table.floor),
  // Le Volumen lit les vues du joueur de la plus récente à la plus ancienne,
  // vingt à la fois. Couvrant : la page se choisit, et ses onglets se comptent
  // (Connues filtre sur `correct`), sans quitter l'index — Turso facture chaque
  // ligne lue, et une page sautée n'y coûte qu'une entrée.
  // Voir specs/ecrans.md#volumen et server/utils/game.ts (readQuestionLog).
  index('seen_questions_user_log_idx').on(table.userId, table.seenAt, table.questionId, table.correct),
  // L'onglet Sangsues, couvrant pour la même raison, dans son ordre de lecture.
  // Partiel : presque aucune question vue n'a raté au rattrapage, et chaque vue
  // paierait sinon une ligne d'index de plus.
  index('seen_questions_user_leech_idx')
    .on(table.userId, table.recoveryFailures, table.seenAt, table.questionId)
    .where(sql`${table.recoveryFailures} > 0`),
])

/**
 * The question served to a player, held server-side until it resolves. At most
 * one per player — hence the primary key. Once resolved it carries the verdict,
 * which survives a refresh and a change of device, until the player moves on.
 * See specs/mecanique.md#réservation.
 */
export const reservations = sqliteTable('reservations', {
  userId: integer('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  questionId: text('question_id')
    .notNull()
    .references(() => questions.id, { onDelete: 'cascade' }),
  /** Which phase served it: the timer and what a failure costs differ. */
  mode: text('mode', { enum: ['ascent', 'recovery'] }).notNull().default('ascent'),
  /** Fixed when the question was reserved; the client's countdown only renders it. */
  expiresAt: integer('expires_at', { mode: 'timestamp' }).notNull(),
  createdAt: integer('created_at', { mode: 'timestamp' })
    .notNull()
    .default(sql`(unixepoch())`),
  resolvedAt: integer('resolved_at', { mode: 'timestamp' }),
  /** Verdict, null while the reservation is still live. */
  correct: integer('correct', { mode: 'boolean' }),
  submittedAnswer: text('submitted_answer'),
  /**
   * Le coffre de cette question loot : `closed` tant qu'il n'est pas ouvert,
   * puis `mimic` ou le sort trouvé. Null quand il n'y a pas de coffre — question
   * ordinaire, ou ratée.
   *
   * Gravé à la résolution, et non dérivé comme le statut loot dont il découle :
   * une contestation acceptée rend la question juste après coup, et le coffre,
   * lui, reste perdu. Le statut est attaché au passage, et le passage est fini.
   * Voir specs/bonus.md#contestation.
   */
  chest: text('chest', { enum: CHEST_STATES }),
})

/**
 * Questions missed, waiting for recovery. Persistent: never reset, it follows the
 * player up the tower; `floor` only says where the question was missed. See
 * specs/mecanique.md#pool-échecs.
 */
export const missedPool = sqliteTable('missed_pool', {
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  questionId: text('question_id')
    .notNull()
    .references(() => questions.id, { onDelete: 'cascade' }),
  floor: integer('floor').notNull(),
  /** Consecutive recovery successes; a wrong answer puts it back to zero. */
  poolSuccesses: integer('pool_successes').notNull().default(0),
  lastFailedAt: integer('last_failed_at', { mode: 'timestamp' }).notNull(),
  /** Last time it was answered in a recovery; null until then. Orders the draw. */
  lastPlayedAt: integer('last_played_at', { mode: 'timestamp' }),
}, table => [
  primaryKey({ columns: [table.userId, table.questionId] }),
  index('missed_pool_user_failed_idx').on(table.userId, table.lastFailedAt),
])

/**
 * The questions drawn for one recovery, in the order they are played. Rows exist
 * only while a recovery is under way: every question is played, and the run's
 * outcome — lives back, or a shorter cooldown — is settled when the last one is.
 * See specs/mecanique.md#déroulement-du-rattrapage.
 */
export const recoveryQuestions = sqliteTable('recovery_questions', {
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  questionId: text('question_id')
    .notNull()
    .references(() => questions.id, { onDelete: 'cascade' }),
  position: integer('position').notNull(),
  /** Null until the question has been played. */
  correct: integer('correct', { mode: 'boolean' }),
}, table => [
  primaryKey({ columns: [table.userId, table.questionId] }),
  index('recovery_questions_user_position_idx').on(table.userId, table.position),
])

/**
 * Les épreuves du combat de boss en cours : tirées à son ouverture, dans un
 * ordre mélangé, puis servies une à une. Comme le tirage d'un rattrapage, elles
 * n'existent que le temps du combat — le suivant les remplace, `crossFloor` les
 * efface. Voir specs/boss.md.
 */
export const bossTrials = sqliteTable('boss_trials', {
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  flagSlug: text('flag_slug')
    .notNull()
    .references(() => flags.slug, { onDelete: 'cascade' }),
  position: integer('position').notNull(),
  /** Fixée quand l'épreuve est servie : son chrono court. Null tant qu'elle attend son tour. */
  expiresAt: integer('expires_at', { mode: 'timestamp' }),
  /** Null tant que l'épreuve n'est pas jugée. */
  resolvedAt: integer('resolved_at', { mode: 'timestamp' }),
  correct: integer('correct', { mode: 'boolean' }),
  submittedAnswer: text('submitted_answer'),
}, table => [primaryKey({ columns: [table.userId, table.position] })])

/**
 * Le duel en cours contre le boss de l'étage 2 : une ligne par joueur, réécrite à
 * chaque tour. Pas une ligne par élément cité : rien ne lit un tour seul, et une
 * manche en compte une centaine. Elle vit et meurt comme `boss_trials`.
 * Voir docs/adr/0015 et specs/boss-etage2-elements.md.
 */
export const bossDuels = sqliteTable('boss_duels', {
  userId: integer('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  /** La manche en cours, 0 pour la première. */
  round: integer('round').notNull(),
  /** Le tour du joueur sur tout le combat : la garde contre deux envois simultanés. */
  turn: integer('turn').notNull(),
  roundsWon: integer('rounds_won').notNull(),
  /** Combien d'éléments cités à deux font caler le boss dans cette manche. Jamais servi au joueur. */
  stallAt: integer('stall_at').notNull(),
  /** Les numéros atomiques cités dans la manche, dans l'ordre, le joueur d'abord. */
  said: text('said', { mode: 'json' }).$type<number[]>().notNull(),
  /** La fin du tour du joueur. Null manche finie. */
  expiresAt: integer('expires_at', { mode: 'timestamp' }),
  /** Pourquoi la manche s'est arrêtée. Null tant qu'elle court. */
  roundEnd: text('round_end', { enum: ROUND_ENDS }),
  /** Ce que le joueur a tapé au tour qui a fini la manche. */
  submittedAnswer: text('submitted_answer'),
})

/**
 * Une contestation : le joueur affirme que sa réponse valait la bonne, l'admin
 * tranche. Une seule par question et par joueur — contester deux fois n'ajoute
 * rien à arbitrer. Voir specs/validation.md#contestation.
 *
 * L'énoncé, la réponse attendue et la réponse contestée sont recopiés à l'ouverture : le verdict
 * rendu reste lisible à l'historique de l'admin et sur le poster du joueur même
 * quand la question est supprimée ou le deck réimporté. La question, elle, passe
 * alors à null. Une contestation encore en attente part avec sa question : il
 * n'y a plus rien à arbitrer. Voir specs/admin.md#file-de-contestation.
 */
export const disputes = sqliteTable('disputes', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  /** Null une fois la question supprimée : seul un verdict rendu survit à sa question. */
  questionId: text('question_id')
    .references(() => questions.id, { onDelete: 'set null' }),
  /** L'énoncé de la question à l'ouverture. */
  statement: text('statement').notNull(),
  /** La réponse affichée de la question à l'ouverture : celle qu'on attendait du joueur. */
  answerLabel: text('answer_label').notNull(),
  /** Ce que le joueur avait répondu, tel que la question vue le gardait. */
  submittedAnswer: text('submitted_answer').notNull(),
  status: text('status', { enum: ['pending', 'accepted', 'rejected'] })
    .notNull()
    .default('pending'),
  createdAt: integer('created_at', { mode: 'timestamp' })
    .notNull()
    .default(sql`(unixepoch())`),
  /** Quand l'admin a tranché. Null tant que la contestation attend. */
  settledAt: integer('settled_at', { mode: 'timestamp' }),
  /**
   * Quand le joueur a lu le verdict sur le poster du camp (« OK »). Null tant
   * qu'il ne l'a pas lu : c'est une nouvelle. Voir specs/ecrans.md#nouvelles.
   */
  noticedAt: integer('noticed_at', { mode: 'timestamp' }),
}, table => [
  unique('disputes_user_question_unique').on(table.userId, table.questionId),
  index('disputes_status_idx').on(table.status, table.createdAt),
])

/**
 * Une tentative achevée : de la reprise à vies pleines jusqu'à la suivante.
 * Écrite au moment où la tentative d'après s'ouvre — pas à la perte de la
 * dernière vie, qu'une contestation acceptée peut annuler.
 *
 * La longueur d'une tentative se compte en questions vues, l'unité de
 * progression du jeu, et non en heures : une soirée entrecoupée de pauses ne
 * vaut pas une longue ascension. Voir specs/ecrans.md#profil.
 */
export const attempts = sqliteTable('attempts', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  startedAt: integer('started_at', { mode: 'timestamp' }).notNull(),
  endedAt: integer('ended_at', { mode: 'timestamp' }).notNull(),
  /** Questions vues pendant la tentative — sa longueur. */
  seen: integer('seen').notNull(),
  /** L'étage où elle s'est achevée. */
  floor: integer('floor').notNull(),
}, table => [index('attempts_user_idx').on(table.userId, table.endedAt)])

/**
 * Une réponse soumise parce que le joueur a quitté la page pendant qu'un timer
 * tournait. Elle porte la ligne du verdict, et une question résolue ainsi
 * n'est pas contestable. Aucun écran ne la compte.
 * Voir specs/anti-triche.md#perte-de-focus.
 */
export const focusLosses = sqliteTable('focus_losses', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  questionId: text('question_id')
    .notNull()
    .references(() => questions.id, { onDelete: 'cascade' }),
  /** La phase qui servait la question : l'ascension coûte une vie, le rattrapage non. */
  mode: text('mode', { enum: ['ascent', 'recovery'] }).notNull(),
  lostAt: integer('lost_at', { mode: 'timestamp' }).notNull(),
}, table => [index('focus_losses_user_idx').on(table.userId, table.lostAt)])

/**
 * Les sorts que le joueur possède et n'a pas encore lancés. Une ligne par
 * exemplaire : les doublons sont illimités, et un lancer en consomme un seul.
 * Voir specs/bonus.md#sorts.
 */
export const pocketSpells = sqliteTable('pocket_spells', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  spell: text('spell', { enum: SPELL_IDS }).notNull(),
  obtainedAt: integer('obtained_at', { mode: 'timestamp' }).notNull(),
}, table => [index('pocket_spells_user_idx').on(table.userId, table.obtainedAt)])

/**
 * Les Objets que le joueur porte dans son sac. Une ligne par Objet : le
 * Fromage, donné à la fin de l'introduction, est le seul aujourd'hui.
 * Voir specs/spec.md (glossaire, « Objet ») et specs/ecrans.md#inventaire.
 */
export const items = sqliteTable('items', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  item: text('item', { enum: ITEM_IDS }).notNull(),
  obtainedAt: integer('obtained_at', { mode: 'timestamp' }).notNull(),
}, table => [index('items_user_idx').on(table.userId, table.obtainedAt)])

/**
 * Les clés du boss : une au plus par joueur et par étage, d'où la clé
 * primaire. À part des sorts en poche, dont l'enum ne l'accepte pas : une clé
 * ne paraît jamais dans le Grimoire. Une clé obtenue porte déjà déverrouillée
 * se stocke quand même. Voir specs/boss.md#obtention-de-la-clé.
 */
export const bossKeys = sqliteTable('boss_keys', {
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  floor: integer('floor').notNull(),
  obtainedAt: integer('obtained_at', { mode: 'timestamp' }).notNull(),
  /** Null tant que le joueur ne l'a pas posée dans une serrure (`placeKey`). */
  placedAt: integer('placed_at', { mode: 'timestamp' }),
}, table => [primaryKey({ columns: [table.userId, table.floor] })])

/**
 * Un sort lancé, et ce qu'il attend pour agir. Une ligne par lancer : le sort
 * est consommé des sorts en poche, et ce qu'il devient vit ici.
 *
 * `anchoredAt` porte tout le cycle de vie, sans second champ qui pourrait le
 * contredire. Null, l'effet attend la prochaine tentative de sa cible. Posé, il
 * vaut le `attemptStartedAt` de la tentative sur laquelle il s'est ancré : il
 * est actif tant que la cible joue celle-là, et mort dès qu'elle en ouvre une
 * autre — consommé ou non, sans qu'aucun ménage n'ait à passer.
 *
 * Le lanceur est gardé pour le journal nominatif, des deux côtés.
 * Voir specs/bonus.md#ancrage-et-durée-de-vie.
 */
export const activeEffects = sqliteTable('active_effects', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  /**
   * La cible : celle qui subit ou reçoit l'effet. Null quand le tirage n'a
   * désigné personne — le pool d'alliés était vide, le sort est parti et n'a
   * rien touché. La ligne reste : elle a coûté un exemplaire et un lancer, et le
   * journal doit pouvoir le dire. Voir specs/bonus.md#tirage-de-la-cible.
   */
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' }),
  casterId: integer('caster_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  spell: text('spell', { enum: SPELL_IDS }).notNull(),
  /** Magie blanche sur soi ou un allié, noire sur un ennemi. */
  face: text('face', { enum: SPELL_FACES }).notNull(),
  castAt: integer('cast_at', { mode: 'timestamp' }).notNull(),
  /**
   * L'attente pendant laquelle le sort est parti, désignée par son **début** —
   * un sort ne se lance que là, donc elle existe toujours. Elle comptait le
   * budget de lancers d'une attente, retiré depuis (docs/adr/0011) ; elle reste
   * pour dire dans quelle attente un sort est parti.
   *
   * Son début et non son échéance : Répit déplace l'échéance, qui ne peut donc
   * pas désigner une attente. Le début, lui, ne bouge pas.
   */
  castCooldownStartedAt: integer('cast_cooldown_started_at', { mode: 'timestamp' })
    .notNull()
    // Même raison qu'`attemptStartedAt` : SQLite refuse une colonne NOT NULL
    // dont le défaut n'est pas constant, donc la migration ne s'appliquerait sur
    // aucune base existante. Le remplissage suit, dans la même migration.
    .default(sql`0`),
  /**
   * L'attente **de la cible** sur laquelle un sort lié à l'attente agit, par son
   * début. Null quand elle n'en vivait pas — ou qu'il n'y avait pas de cible.
   *
   * Distincte de `castCooldownStartedAt` depuis qu'on lance sur un allié : le
   * lanceur est toujours en attente, la cible ne l'est pas forcément, et ce ne
   * sont plus les mêmes. L'une date le lancer, l'autre borne la vie de l'effet
   * chez la cible. Voir specs/bonus.md#ancrage-et-durée-de-vie.
   */
  targetCooldownStartedAt: integer('target_cooldown_started_at', { mode: 'timestamp' }),
  /** La tentative sur laquelle l'effet s'est ancré. Null tant qu'il attend. */
  anchoredAt: integer('anchored_at', { mode: 'timestamp' }),
  /**
   * Quand la cible a lu ce lancer sur le poster du camp (« OK »). Null tant
   * qu'elle ne l'a pas lu : c'est une nouvelle. Voir specs/ecrans.md#nouvelles.
   */
  noticedAt: integer('noticed_at', { mode: 'timestamp' }),
}, table => [
  index('active_effects_user_idx').on(table.userId, table.anchoredAt),
  index('active_effects_caster_idx').on(table.casterId, table.castAt),
  // ponytail: index du budget de lancers, retiré (docs/adr/0011) ; plus rien ne
  // le lit. À supprimer à la prochaine migration, pas de migration pour lui seul.
  index('active_effects_caster_cooldown_idx')
    .on(table.casterId, table.castCooldownStartedAt),
])

/**
 * Les réglages du jeu, en une seule ligne — d'où la clé figée à 1. Il n'y en a
 * qu'un pour l'instant, la maintenance ; une table plutôt qu'une variable
 * d'environnement parce que l'admin l'actionne en cours de route, sans redéployer.
 * Voir specs/admin.md#maintenance.
 */
export const settings = sqliteTable('settings', {
  id: integer('id').primaryKey(),
  /**
   * Depuis quand le jeu est fermé aux joueurs. Null quand il est ouvert : une date
   * plutôt qu'un booléen, pour que l'administration sache aussi depuis combien de
   * temps elle a fermé.
   */
  maintenanceSince: integer('maintenance_since', { mode: 'timestamp' }),
}, table => [check('settings_single_row', sql`${table.id} = 1`)])

/**
 * Les succès débloqués, un par ligne, acquis à vie. La clé composite dit tout :
 * un succès ne se débloque qu'une fois, et l'insert n'a donc qu'à ignorer les
 * conflits pour être idempotent — ce qu'il rend alors est exactement ce qui vient
 * d'être gagné. Voir specs/succes.md.
 */
export const achievements = sqliteTable('achievements', {
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  achievement: text('achievement', { enum: ACHIEVEMENT_IDS }).notNull(),
  unlockedAt: integer('unlocked_at', { mode: 'timestamp' }).notNull(),
  /**
   * Quand son toast a été joué. Posé au déblocage quand le joueur en est
   * l'auteur ; null quand il s'est débloqué sans lui (contestation tranchée,
   * malédiction reçue) — le toast attend alors son retour au camp.
   * Voir specs/succes.md#affichage.
   */
  announcedAt: integer('announced_at', { mode: 'timestamp' }),
}, table => [primaryKey({ columns: [table.userId, table.achievement] })])

/**
 * Les cadeaux reçus, un par ligne et par occasion : la clé composite empêche de
 * recevoir deux fois le même. C'est aussi une nouvelle du poster, qui porte sa
 * date et sa lecture comme les autres. Voir server/utils/gifts.ts.
 */
export const gifts = sqliteTable('gifts', {
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  gift: text('gift', { enum: GIFT_IDS }).notNull(),
  givenAt: integer('given_at', { mode: 'timestamp' }).notNull(),
  /** Quand le joueur a lu la nouvelle (« OK ») ; null tant qu'il ne l'a pas lue. */
  noticedAt: integer('noticed_at', { mode: 'timestamp' }),
}, table => [primaryKey({ columns: [table.userId, table.gift] })])

/**
 * Ce que chaque étage contient. Une propriété du deck, partagée par tous les
 * joueurs et changée seulement quand l'administration l'édite — donc écrite une
 * fois là, et lue en une ligne partout ailleurs.
 *
 * Elle se comptait à chaque lecture d'état. Un `count(*)` parcourt l'index de
 * l'étage entier : mille lignes facturées pour apprendre un nombre qui ne bouge
 * pas. Un cache mémoire ne sauvait rien — en serverless, chaque invocation
 * froide repart d'un process neuf. Voir server/utils/deck.ts.
 */
export const deckFloors = sqliteTable('deck_floors', {
  floor: integer('floor').primaryKey(),
  total: integer('total').notNull().default(0),
})

/**
 * Les drapeaux du boss de l'étage 1 : le contenu de ses épreuves. Un catalogue
 * fixe, curaté une fois dans scripts/flags.json et chargé par
 * `pnpm db:seed-flags`, jamais administré. Une table à part du deck : ce ne sont
 * pas des questions, et le joueur ne les « voit » jamais au sens du deck.
 * Voir specs/boss-etage1-drapeaux.md.
 */
export const flags = sqliteTable('flags', {
  /** L'identifiant lisible, celui du fichier source. Jamais servi au joueur : il dit la réponse. */
  slug: text('slug').primaryKey(),
  /**
   * Le nom du fichier sous public/images/boss/1/flags/, sans extension. Tiré au
   * hasard une fois : un nom lisible donnait la réponse dans l'URL de l'image,
   * et laissait deviner quels pays sont dans le lot (#131).
   */
  image: text('image').notNull().unique(),
  /** Le combat de boss qui le sert, 1 à 6 : c'est ce qui fait sa difficulté. */
  bossAttemptNumber: integer('boss_attempt_number').notNull(),
  /** Ce que le joueur lit sur échec ; jamais comparé à sa saisie. */
  answerLabel: text('answer_label').notNull(),
  /**
   * Toutes les formulations qui valident le drapeau. Une colonne et non une table
   * comme celle du deck : le catalogue ne s'édite jamais réponse par réponse.
   */
  acceptedAnswers: text('accepted_answers', { mode: 'json' }).$type<string[]>().notNull(),
}, table => [
  index('flags_boss_attempt_idx').on(table.bossAttemptNumber),
  check('flags_boss_attempt_range', sql`${table.bossAttemptNumber} BETWEEN 1 AND 6`),
])

export type User = typeof users.$inferSelect
export type Whitelist = typeof whitelist.$inferSelect
export type Question = typeof questions.$inferSelect
export type AcceptedAnswer = typeof acceptedAnswers.$inferSelect
export type Category = typeof categories.$inferSelect
export type SeenQuestion = typeof seenQuestions.$inferSelect
export type Reservation = typeof reservations.$inferSelect
export type MissedPoolEntry = typeof missedPool.$inferSelect
export type RecoveryQuestion = typeof recoveryQuestions.$inferSelect
export type Dispute = typeof disputes.$inferSelect
export type Attempt = typeof attempts.$inferSelect
export type FocusLoss = typeof focusLosses.$inferSelect
export type PocketSpell = typeof pocketSpells.$inferSelect
export type Item = typeof items.$inferSelect
export type ActiveEffect = typeof activeEffects.$inferSelect
export type Settings = typeof settings.$inferSelect
export type Achievement = typeof achievements.$inferSelect
export type Flag = typeof flags.$inferSelect
export type BossTrial = typeof bossTrials.$inferSelect
export type BossDuel = typeof bossDuels.$inferSelect
