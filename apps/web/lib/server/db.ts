// D1 schema, taxonomy seed and the demo student. Runs once per worker isolate.

import { getDb } from "./env";
import { newId, nowIso } from "./models";
import type { D1Database } from "./d1";

export * from "./env";
export type { D1Database };

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    full_name TEXT NOT NULL,
    password_hash TEXT,
    avatar_url TEXT,
    role TEXT NOT NULL DEFAULT 'student',
    email_verified INTEGER NOT NULL DEFAULT 0,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS user_profiles (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    college_name TEXT, degree TEXT, department TEXT,
    academic_year INTEGER, graduation_year INTEGER,
    city TEXT, state TEXT, country TEXT,
    latitude REAL, longitude REAL,
    preferred_radius_km INTEGER NOT NULL DEFAULT 50,
    profile_visibility TEXT NOT NULL DEFAULT 'private',
    github_url TEXT, portfolio_url TEXT,
    previous_hackathons INTEGER NOT NULL DEFAULT 0,
    completed_projects INTEGER NOT NULL DEFAULT 0,
    custom_interests TEXT NOT NULL DEFAULT '[]',
    preferred_formats TEXT NOT NULL DEFAULT '["online","offline","hybrid"]',
    preferred_categories TEXT NOT NULL DEFAULT '[]',
    preferred_levels TEXT NOT NULL DEFAULT '["beginner","intermediate","advanced"]',
    free_only INTEGER NOT NULL DEFAULT 0,
    preferred_team_mode TEXT NOT NULL DEFAULT 'any',
    preferred_max_duration_days INTEGER,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS skills (id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, category TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS interests (id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, category TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS learning_goals (id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE)`,
  `CREATE TABLE IF NOT EXISTS event_category_defs (id TEXT PRIMARY KEY, slug TEXT NOT NULL UNIQUE, name TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS student_skills (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    skill_id TEXT NOT NULL REFERENCES skills(id) ON DELETE CASCADE,
    proficiency INTEGER NOT NULL DEFAULT 2,
    years_experience REAL,
    projects TEXT NOT NULL DEFAULT '[]',
    experience_verified INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL,
    UNIQUE(user_id, skill_id)
  )`,
  `CREATE TABLE IF NOT EXISTS user_interests (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    interest_id TEXT NOT NULL REFERENCES interests(id) ON DELETE CASCADE,
    PRIMARY KEY (user_id, interest_id)
  )`,
  `CREATE TABLE IF NOT EXISTS student_learning_goals (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    goal_id TEXT NOT NULL REFERENCES learning_goals(id) ON DELETE CASCADE,
    PRIMARY KEY (user_id, goal_id)
  )`,
  `CREATE TABLE IF NOT EXISTS events (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    slug TEXT NOT NULL UNIQUE,
    description TEXT NOT NULL DEFAULT '',
    organizer_name TEXT NOT NULL,
    organizer_website TEXT,
    event_type TEXT NOT NULL DEFAULT 'hackathon',
    format TEXT NOT NULL DEFAULT 'online',
    status TEXT NOT NULL DEFAULT 'published',
    verification_status TEXT NOT NULL DEFAULT 'unverified',
    registration_status TEXT NOT NULL DEFAULT 'open',
    registration_url TEXT,
    official_website TEXT,
    registration_start TEXT,
    registration_deadline TEXT,
    event_start TEXT,
    event_end TEXT,
    timezone TEXT NOT NULL DEFAULT 'UTC',
    venue_name TEXT,
    city TEXT, state TEXT, country TEXT,
    latitude REAL, longitude REAL,
    registration_fee REAL NOT NULL DEFAULT 0,
    currency TEXT NOT NULL DEFAULT 'USD',
    prize_pool REAL,
    prize_currency TEXT NOT NULL DEFAULT 'USD',
    min_team_size INTEGER, max_team_size INTEGER,
    eligibility TEXT,
    eligibility_rules TEXT NOT NULL DEFAULT '{}',
    required_skills TEXT NOT NULL DEFAULT '[]',
    preferred_skills TEXT NOT NULL DEFAULT '[]',
    experience_level TEXT NOT NULL DEFAULT 'any',
    learning_outcomes TEXT NOT NULL DEFAULT '[]',
    banner_url TEXT,
    discovered_at TEXT NOT NULL,
    last_verified_at TEXT,
    last_updated_at TEXT NOT NULL,
    deleted_at TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_events_start ON events(event_start)`,
  `CREATE INDEX IF NOT EXISTS idx_events_deadline ON events(registration_deadline)`,
  `CREATE TABLE IF NOT EXISTS event_categories (
    event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    category_id TEXT NOT NULL REFERENCES event_category_defs(id) ON DELETE CASCADE,
    PRIMARY KEY (event_id, category_id)
  )`,
  `CREATE TABLE IF NOT EXISTS event_sources (
    id TEXT PRIMARY KEY,
    event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    source_name TEXT NOT NULL,
    source_event_id TEXT,
    source_url TEXT NOT NULL,
    source_type TEXT NOT NULL DEFAULT 'api',
    raw_data TEXT NOT NULL DEFAULT '{}',
    first_seen_at TEXT NOT NULL,
    last_seen_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_sources_event ON event_sources(event_id)`,
  `CREATE INDEX IF NOT EXISTS idx_sources_key ON event_sources(source_name, source_event_id)`,
  `CREATE TABLE IF NOT EXISTS event_verifications (
    id TEXT PRIMARY KEY,
    event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    verification_type TEXT NOT NULL,
    verification_status TEXT NOT NULL,
    evidence_url TEXT, evidence_summary TEXT, confidence_score REAL,
    verified_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS event_change_logs (
    id TEXT PRIMARY KEY,
    event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    changed_field TEXT NOT NULL, old_value TEXT, new_value TEXT,
    changed_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS source_scans (
    id TEXT PRIMARY KEY,
    source_name TEXT NOT NULL,
    started_at TEXT NOT NULL, completed_at TEXT,
    status TEXT NOT NULL DEFAULT 'running',
    events_discovered INTEGER NOT NULL DEFAULT 0,
    events_updated INTEGER NOT NULL DEFAULT 0,
    events_rejected INTEGER NOT NULL DEFAULT 0,
    error_message TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS saved_events (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    saved_at TEXT NOT NULL,
    PRIMARY KEY (user_id, event_id)
  )`,
  `CREATE TABLE IF NOT EXISTS recommendation_feedback (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    feedback_type TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS notifications (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    event_id TEXT REFERENCES events(id) ON DELETE SET NULL,
    notification_type TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL,
    is_read INTEGER NOT NULL DEFAULT 0,
    scheduled_at TEXT, sent_at TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS event_reminders (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    remind_at TEXT NOT NULL,
    sent_at TEXT,
    created_at TEXT NOT NULL,
    UNIQUE(user_id, event_id)
  )`,
  `CREATE TABLE IF NOT EXISTS registration_clicks (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    destination_domain TEXT,
    clicked_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS registration_profiles (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    approved_profile_fields TEXT NOT NULL DEFAULT '{}',
    consent_updated_at TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS moderation_reports (
    id TEXT PRIMARY KEY,
    reporter_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    event_id TEXT REFERENCES events(id) ON DELETE SET NULL,
    reason TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
];

const INTERESTS: Record<string, string[]> = {
  Programming: ["Python", "C", "C++", "Java", "JavaScript", "TypeScript", "Rust", "Go"],
  Development: [
    "Frontend Development",
    "Backend Development",
    "Full-Stack Development",
    "Android Development",
    "iOS Development",
    "Game Development",
  ],
  "Artificial Intelligence": [
    "Artificial Intelligence",
    "Machine Learning",
    "Deep Learning",
    "Generative AI",
    "Natural Language Processing",
    "Computer Vision",
  ],
  Data: ["Data Science", "Data Analytics", "Data Engineering", "Big Data"],
  Infrastructure: ["Cloud Computing", "DevOps", "Cybersecurity", "Networking", "Database Systems"],
  "Emerging Technologies": [
    "Blockchain",
    "Web3",
    "Robotics",
    "Internet of Things",
    "Embedded Systems",
    "AR/VR",
  ],
};

const SKILLS: Record<string, string[]> = {
  Programming: ["Python", "C", "C++", "Java", "JavaScript", "TypeScript", "Rust", "Go", "Kotlin", "Swift"],
  Web: ["React", "Node.js", "Next.js", "Django", "FastAPI", "HTML/CSS"],
  Mobile: ["Android Development", "iOS Development", "Flutter"],
  "AI/ML": [
    "Artificial Intelligence",
    "Machine Learning",
    "Deep Learning",
    "Generative AI",
    "Natural Language Processing",
    "Computer Vision",
    "TensorFlow",
    "PyTorch",
  ],
  Data: ["Data Science", "Data Analytics", "Data Engineering", "Big Data", "PostgreSQL", "MySQL", "MongoDB"],
  Infrastructure: ["Cloud Computing", "DevOps", "Cybersecurity", "Networking", "Docker", "Kubernetes", "Linux"],
  "Emerging Tech": ["Blockchain", "Web3", "Robotics", "Internet of Things", "Embedded Systems", "Arduino"],
  Tools: ["Git"],
};

const LEARNING_GOALS = [
  "Learn new technologies",
  "Improve programming skills",
  "Gain practical experience",
  "Build projects",
  "Win competitions",
  "Build a portfolio",
  "Network with developers",
  "Explore career paths",
  "Prepare for internships",
  "Improve problem-solving abilities",
];

const CATEGORIES: Record<string, string> = {
  "ai-ml": "AI & Machine Learning",
  "web-dev": "Web Development",
  mobile: "Mobile Development",
  data: "Data Science",
  cybersecurity: "Cybersecurity",
  "cloud-devops": "Cloud & DevOps",
  "blockchain-web3": "Blockchain & Web3",
  "robotics-iot": "Robotics & IoT",
  "game-dev": "Game Development",
  "competitive-programming": "Competitive Programming",
};

export const DEMO_EMAIL = "student@hackradar.dev";
export const DEMO_PASSWORD = "DemoPass123!";

async function seedTaxonomy(db: D1Database): Promise<void> {
  const statements = [];
  for (const [category, names] of Object.entries(INTERESTS)) {
    for (const name of names) {
      statements.push(db.prepare("INSERT OR IGNORE INTO interests (id, name, category) VALUES (?, ?, ?)").bind(newId(), name, category));
    }
  }
  for (const [category, names] of Object.entries(SKILLS)) {
    for (const name of names) {
      statements.push(db.prepare("INSERT OR IGNORE INTO skills (id, name, category) VALUES (?, ?, ?)").bind(newId(), name, category));
    }
  }
  for (const name of LEARNING_GOALS) {
    statements.push(db.prepare("INSERT OR IGNORE INTO learning_goals (id, name) VALUES (?, ?)").bind(newId(), name));
  }
  for (const [slug, name] of Object.entries(CATEGORIES)) {
    statements.push(db.prepare("INSERT OR IGNORE INTO event_category_defs (id, slug, name) VALUES (?, ?, ?)").bind(newId(), slug, name));
  }
  await db.batch(statements);
}

async function seedDemoUser(db: D1Database): Promise<void> {
  const existing = await db.prepare("SELECT id FROM users WHERE email = ?").bind(DEMO_EMAIL).first<{ id: string }>();
  if (existing) return;
  // Imported lazily to avoid a circular import with auth helpers.
  const { hashPassword } = await import("./auth");
  const now = nowIso();
  const userId = newId();
  const hash = await hashPassword(DEMO_PASSWORD);
  await db
    .prepare(
      "INSERT INTO users (id, email, full_name, password_hash, role, email_verified, is_active, created_at, updated_at) VALUES (?, ?, ?, ?, 'student', 1, 1, ?, ?)",
    )
    .bind(userId, DEMO_EMAIL, "Demo Student", hash, now, now)
    .run();
  await db
    .prepare(
      `INSERT INTO user_profiles (user_id, college_name, degree, department, academic_year, graduation_year, city, state, country, latitude, longitude, preferred_radius_km, github_url, previous_hackathons, completed_projects, updated_at)
       VALUES (?, 'Demo Institute of Technology', 'B.Tech', 'Computer Science and Engineering', 3, 2027, 'Hyderabad', 'Telangana', 'India', 17.385, 78.4867, 100, 'https://github.com/example', 1, 2, ?)`,
    )
    .bind(userId, now)
    .run();

  const skills: Array<[string, number]> = [
    ["Python", 3],
    ["JavaScript", 3],
    ["React", 2],
    ["Machine Learning", 2],
    ["C++", 2],
    ["PostgreSQL", 2],
  ];
  for (const [name, level] of skills) {
    const skill = await db.prepare("SELECT id FROM skills WHERE name = ?").bind(name).first<{ id: string }>();
    if (skill) {
      await db
        .prepare("INSERT OR IGNORE INTO student_skills (id, user_id, skill_id, proficiency, updated_at) VALUES (?, ?, ?, ?, ?)")
        .bind(newId(), userId, skill.id, level, now)
        .run();
    }
  }
  for (const name of ["Artificial Intelligence", "Machine Learning", "Data Science", "Web3", "Android Development", "Python"]) {
    const interest = await db.prepare("SELECT id FROM interests WHERE name = ?").bind(name).first<{ id: string }>();
    if (interest) {
      await db.prepare("INSERT OR IGNORE INTO user_interests (user_id, interest_id) VALUES (?, ?)").bind(userId, interest.id).run();
    }
  }
  for (const name of ["Learn new technologies", "Build projects", "Gain practical experience", "Win competitions"]) {
    const goal = await db.prepare("SELECT id FROM learning_goals WHERE name = ?").bind(name).first<{ id: string }>();
    if (goal) {
      await db.prepare("INSERT OR IGNORE INTO student_learning_goals (user_id, goal_id) VALUES (?, ?)").bind(userId, goal.id).run();
    }
  }
}

let ready: Promise<void> | null = null;

/** Create tables (once per isolate) and seed the taxonomy + demo student. */
export function ensureDatabase(): Promise<void> {
  if (!ready) {
    ready = (async () => {
      const db = getDb();
      for (const statement of SCHEMA) {
        await db.prepare(statement).run();
      }
      await db.prepare("CREATE INDEX IF NOT EXISTS idx_reminder_due ON event_reminders(sent_at, remind_at)").run();
      await seedTaxonomy(db);
      await seedDemoUser(db);
    })().catch((error) => {
      ready = null;
      throw error;
    });
  }
  return ready;
}
