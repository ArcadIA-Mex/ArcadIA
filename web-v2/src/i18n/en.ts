import { enV2 } from './v2';
import type { Messages } from './types';
export const en: Messages = {
...{
  "transport": {
    "offline": "No connection. Check your internet and try again.",
    "timeout": "The request took too long. Please try again.",
    "support": "{message} (code: {code})"
  },
  "ui": {
    "confirm": "Confirm",
    "cancel": "Cancel",
    "close": "Close",
    "retry": "Try again",
    "loading": "Loading…",
    "showPassword": "Show password",
    "hidePassword": "Hide password"
  },
  "auth": {
    "secure": "Accounts created and managed by your school",
    "login": {
      "title": "Log in",
      "subtitle": "With your school’s textbooks",
      "email": "Email",
      "emailPh": "name@school.mx",
      "password": "Password",
      "forgot": "Forgot your password?",
      "forgotTitle": "Recover your access",
      "forgotBody": "Your school created your account. Ask your school administration to use “Reset password” on your account; they will give you a new password in person.",
      "submit": "Enter my classroom",
      "submitting": "Logging in…",
      "or": "or",
      "noAccount": "Don't have an account?",
      "signupLink": "Sign up free",
      "emptyError": "Enter your email and password.",
      "failed": "Could not log in. Check your details."
    },
    "register": {
      "title": "Create your account",
      "subtitle": "Enter the code your school gave you to activate your account.",
      "code": "Access code",
      "codePh": "ARC-XXXXXXXX",
      "nombre": "First name",
      "nombrePh": "Your first name",
      "apellido": "Last name",
      "apellidoPh": "Your last name",
      "email": "Email",
      "emailPh": "name@school.mx",
      "password": "Password",
      "passwordHint": "At least 8 characters.",
      "submit": "Create account",
      "submitting": "Creating account…",
      "haveAccount": "Already have an account?",
      "loginLink": "Log in",
      "emptyError": "Fill in every field.",
      "passwordError": "The password must be at least 8 characters.",
      "failed": "Could not create the account. Check your access code."
    },
    "account": {
      "title": "My account",
      "school": "School",
      "email": "Email",
      "role": "Role",
      "changePassword": "Change password",
      "current": "Current password",
      "next": "New password",
      "confirmNext": "Confirm new password",
      "mismatch": "The passwords do not match.",
      "tooShort": "The new password must be at least 8 characters.",
      "submit": "Update password",
      "success": "Your password was updated.",
      "failed": "Could not change the password.",
      "logoutConfirm": "Log out on this device?"
    }
  },
  "site": {
    "nav": {
      "login": "Log in",
      "register": "Sign up"
    },
    "hero": {
      "line1": "Simpler",
      "line2": "to teach.",
      "line3": "Clearer",
      "line4": "to learn.",
      "cta": "Register my school",
      "body": "ArcadIA is an AI learning platform made for Mexico: its agents explain topics from the SEP textbooks and support every student as they learn.",
      "sep": "SEP content",
      "safe": "Accounts run by your school",
      "mexico": "Made for Mexico",
      "imageAlt": "ArcadIA characters: smiling books and figures celebrating"
    },
    "levels": {
      "overline": "Start here",
      "title": "What level are you in?",
      "body": "Choose your level to see how ArcadIA supports you.",
      "secundaria": "Middle school",
      "secundariaGrades": "7th · 8th · 9th",
      "secundariaBody": "Clear explanations and help with the textbooks for your subjects.",
      "secundariaCta": "Go to middle school",
      "preparatoria": "High school",
      "preparatoriaGrades": "10th · 11th · 12th",
      "preparatoriaBody": "Go deeper, prepare for your exams and discover more.",
      "preparatoriaCta": "Go to high school"
    },
    "tools": {
      "overline": "Our tools",
      "title": "Five ways to learn better",
      "explica": "Step-by-step explanations written for your grade.",
      "resumia": "Summarizes content into key ideas quickly.",
      "destaca": "Highlights key concepts and SEP dates.",
      "planifica": "Builds a personal study and goals plan.",
      "busca": "Ask specific questions in plain language."
    },
    "stats": {
      "students": "25M",
      "studentsLabel": "Million",
      "studentsBody": "students in basic education in Mexico.",
      "schools": "240K",
      "schoolsLabel": "Schools",
      "schoolsBody": "in Mexico that can bring AI to their classrooms.",
      "tools": "5",
      "toolsLabel": "Agents",
      "toolsBody": "specialized AI agents for independent learning.",
      "aligned": "SEP",
      "alignedLabel": "Textbooks",
      "alignedBody": "The agents answer from your school’s textbooks."
    },
    "footer": {
      "privacy": "Privacy",
      "terms": "Terms",
      "contact": "Contact",
      "pricing": "Pricing",
      "rights": "© 2026 ArcadIA. All rights reserved.",
      "sep": "Built on SEP textbooks"
    },
    "level": {
      "secundariaTitle": "ArcadIA for middle school",
      "secundariaBody": "For 7th to 9th grade students. Your SEP textbooks, explained step by step by five agents that show you the textbook page when the answer comes from it.",
      "preparatoriaTitle": "ArcadIA for high school",
      "preparatoriaBody": "For 10th to 12th grade students. Prepare for exams with summaries, study plans and explanations based on your textbooks.",
      "point1": "Your school gives you an access code to create your account.",
      "point2": "The agents help you understand your textbook: use them to learn, not to copy.",
      "point3": "The AI suggests grades and your teachers can review and adjust them.",
      "login": "I have an account",
      "register": "I have an access code"
    },
    "pricing": {
      "title": "Pricing",
      "subtitle": "We work directly with each school. Tell us how many students and teachers you have and we will send a proposal.",
      "pilot": "Pilot",
      "pilotBody": "One group or grade for an agreed period, supported by the ArcadIA team.",
      "school": "School",
      "schoolBody": "Every group in your school, class management, AI limits and reports.",
      "network": "School network",
      "networkBody": "Several schools. Tell us how you are organized and we will put together a proposal.",
      "includes": "Includes",
      "feature1": "All five agents with textbook citations",
      "feature2": "Assignments, quizzes and AI-assisted grading, with review tools for teachers",
      "feature3": "Accounts and data managed by your school",
      "cta": "Request a proposal",
      "note": "Design pending: this page will be updated with the final Figma design."
    },
    "contact": {
      "title": "Contact",
      "subtitle": "Want to bring ArcadIA to your school? Write to us and we will get back to you.",
      "name": "Name",
      "email": "Email",
      "school": "School",
      "role": "Your role",
      "roles": {
        "direccion": "School leadership",
        "docente": "Teacher",
        "familia": "Family",
        "otro": "Other"
      },
      "message": "Message",
      "send": "Send message",
      "sent": "Thank you! We will be in touch soon.",
      "required": "Enter your name, email and message.",
      "consent": "We will only use this information to reply to your message.",
      "failed": "We could not send your message from here.",
      "mailto": "Email us at {email}",
      "mailSubject": "I want to bring ArcadIA to my school"
    },
    "legal": {
      "draft": "Draft pending legal review. The ArcadIA team will publish the final text.",
      "privacyTitle": "Privacy notice",
      "termsTitle": "Terms and conditions",
      "updated": "Last updated: {date}"
    }
  },
  "errors": {
    "generic": "Something went wrong. Please try again.",
    "notFoundTitle": "Page not found",
    "notFoundBody": "The page you are looking for does not exist or has moved.",
    "backHome": "Back to home",
    "crashTitle": "Something went wrong",
    "crashBody": "An unexpected error occurred. Reload the page or go back home.",
    "rateLimited": "Too many attempts. Wait a few minutes and try again."
  },
  "nav": {
    "main": "Main navigation",
    "home": "Home",
    "account": "My account",
    "more": "More",
    "work": "My work",
    "assignments": "Assignments",
    "classes": "Classes",
    "myClasses": "My classes",
    "users": "Users",
    "caps": "AI limits",
    "analytics": "Analytics",
    "agents": "Agents",
    "explore": "Explore",
    "profile": "Profile",
    "quizzes": "Quizzes",
    "concepts": "Key concepts",
    "materials": "Materials",
    "notes": "Class notes",
    "books": "Textbooks",
    "bookReview": "Textbook review",
    "monitor": "Monitor",
    "trends": "Trends",
    "limits": "Limits",
    "topics": "What students ask",
    "insights": "Learning",
    "lessons": "Lesson plans",
    "slides": "Presentations",
    "exporter": "Export exam",
    "logout": "Log out",
    "language": "Language",
    "accountMenu": "Account menu",
    "skipToContent": "Skip to content",
    "roles": {
      "estudiante": "Student",
      "docente": "Teacher",
      "admin": "Administration"
    }
  }
},
v2: enV2,
} as const;
