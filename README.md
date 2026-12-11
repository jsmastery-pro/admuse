<div align="center">
  <br />
    <a href="https://youtu.be/J6kttoGEiA4" target="_blank">
      <img src="public/readme/readme-hero.webp" alt="Project Banner">
    </a>
  <br />

  <div>
<img src="https://img.shields.io/badge/-Next.js-000000?style=for-the-badge&logo=nextdotjs&logoColor=white" />
<img src="https://img.shields.io/badge/-Cloudinary-3448C5?style=for-the-badge&logo=cloudinary&logoColor=white" />
<img src="https://img.shields.io/badge/-Clerk-6C47FF?style=for-the-badge&logo=clerk&logoColor=white" />
<img src="https://img.shields.io/badge/-Prisma-2D3748?style=for-the-badge&logo=prisma&logoColor=white" />
<img src="https://img.shields.io/badge/-Tailwind_CSS-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white" />
<img src="https://img.shields.io/badge/-TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white" />
  </div>

  <h3 align="center">AdMuse | AI Ad Studio</h3>

   <div align="center">
     Build this project step by step with our detailed tutorial on <a href="https://www.youtube.com/watch?v=XUkNR-JfHwo" target="_blank"><b>JavaScript Mastery</b></a> YouTube. Join the JSM family!
    </div>
</div>

## 📋 <a name="table">Table of Contents</a>

1. ✨ [Introduction](#introduction)
2. ⚙️ [Tech Stack](#tech-stack)
3. 🔋 [Features](#features)
4. 🤸 [Quick Start](#quick-start)
5. 🔗 [Assets](#links)
6. 🚀 [More](#more)

## 🚨 Tutorial

This repository contains the code corresponding to an in-depth tutorial available on our YouTube channel, <a href="https://youtu.be/J6kttoGEiA4" target="_blank"><b>JavaScript Mastery</b></a>.

If you prefer visual learning, this is the perfect resource for you. Follow our tutorial to learn how to build projects like these step-by-step in a beginner-friendly manner!

<a href="https://youtu.be/J6kttoGEiA4" target="_blank"><img src="https://github.com/sujatagunale/EasyRead/assets/151519281/1736fca5-a031-4854-8c09-bc110e3bc16d" /></a>

## <a name="introduction">✨ Introduction</a>

AdMuse is an AI ad studio that turns ordinary product photos into professional advertisements. Upload a product image, describe the ad you want, and get up to four different concepts back. Then refine them by chatting: change the background, adjust the lighting, remove unwanted objects and add a headline, with every edit saved as a new version.

Around the image workflow, the project covers accounts, teams, Free, Pro and Team plans with real checkout, and a credit system that never double charges, along with the system design decisions behind each part.

If you're getting started and need assistance or face any bugs, join our active Discord community with over **50k+** members. It's a place where people help each other out.

<a href="https://discord.com/invite/n6EdbFJ" target="_blank"><img src="https://github.com/sujatagunale/EasyRead/assets/151519281/618f4872-1e10-42da-8213-1d69e486d02e" /></a>

## <a name="tech-stack">⚙️ Tech Stack</a>

- **[Next.js](https://nextjs.org/)** is a React framework for building full-stack web applications with routing, server rendering and API endpoints in a single project. It powers the AdMuse interface and the server-side logic behind generation and credits.

- **[Cloudinary](https://cld.media/javascriptmastery)** is a media platform for storing, transforming, optimizing and delivering images at scale. In AdMuse it handles uploads, AI generation, every edit and resize, and fast delivery of the results.

- **[Clerk](https://go.clerk.com/js-mastery)** is an authentication and user management platform with prebuilt UI components. In AdMuse it handles sign-in, teams where people invite each other, and subscription billing for the Free, Pro and Team plans.

- **[Prisma](https://www.prisma.io/)** is a TypeScript ORM that gives type-safe access to a database through a generated client. In AdMuse it connects to Prisma Postgres to store chats, images and credits, with a database that enforces your rules.

- **[Tailwind CSS](https://tailwindcss.com/)** is a utility-first CSS framework for styling interfaces directly in markup. It is used to style the AdMuse interface.

- **[TypeScript](https://www.typescriptlang.org/)** is a typed superset of JavaScript that catches errors at compile time. It types the whole AdMuse codebase.

## <a name="features">🔋 Features</a>

👉 **Product Photo to Ad**: Upload a product image, describe the ad you want, and generate it with AI.

👉 **Multiple Concepts**: Get up to four different ad concepts at once and pick the strongest one.

👉 **Chat-Based Editing**: Change backgrounds, adjust lighting, remove objects and add headlines by chatting.

👉 **Version History**: Every edit is saved as a new version, so you can always go back.

👉 **Resize and Download**: Resize your ads for any platform and download the final results.

👉 **Authentication**: Sign-in and accounts so every chat and image has an owner.

👉 **Teams**: Invite others to your organization and work in the same chats.

👉 **Plans and Checkout**: Free, Pro and Team plans with real subscription checkout.

👉 **Safe Credits**: A credit system that can't double charge on double clicks, retries or concurrent requests.

And many more, including code architecture and reusability.

## <a name="quick-start">🤸 Quick Start</a>

Follow these steps to set up the project locally on your machine.

**Prerequisites**

Make sure you have the following installed on your machine:

- [Git](https://git-scm.com/)
- [Node.js](https://nodejs.org/en)
- [npm](https://www.npmjs.com/) (Node Package Manager)

**Cloning the Repository**

```bash
git clone 
```

**Installation**

Install the project dependencies using npm:

```bash
npm install
```

**Set Up Environment Variables**

Create a new file named `.env` in the root of your project and add the following content:

```env
NEXT_PUBLIC_CLERK_SIGN_IN_URL=/sign-in
NEXT_PUBLIC_CLERK_SIGN_UP_URL=/sign-up
NEXT_PUBLIC_CLERK_SIGN_IN_FALLBACK_REDIRECT_URL=/
NEXT_PUBLIC_CLERK_SIGN_UP_FALLBACK_REDIRECT_URL=/

# Clerk
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=
CLERK_SECRET_KEY=
NEXT_PUBLIC_CLERK_PRO_PLAN_ID=
NEXT_PUBLIC_CLERK_TEAM_PLAN_ID=

# Database
DATABASE_URL=
SEED_USER_ID=

# Cloudinary
CLOUDINARY_CLOUD_NAME=
CLOUDINARY_API_KEY=
CLOUDINARY_API_SECRET=
CLOUDINARY_URL=
```

Replace the placeholder values with your real credentials. You can get these by signing up at: [**Cloudinary**](https://cld.media/javascriptmastery), [**Clerk**](https://go.clerk.com/js-mastery) and [**Prisma**](https://www.prisma.io/).

**Running the Project**

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser to view the project.

## <a name="links">🔗 Assets</a>

Assets and snippets used in the project can be found in the **[video kit][(](https://jsmastery.com/video-kit/40132ff2-4ab8-47a7-9539-70ead4013821))**.

<a href="https://jsmastery.com/video-kit/40132ff2-4ab8-47a7-9539-70ead4013821" target="_blank">
  <img src="public/readme/readme-videokit.webp" alt="Video Kit Banner">
</a>

## <a name="more">🚀 More</a>

**Advance your skills with our Pro Course**

Enjoyed creating this project? Dive deeper into our PRO courses for a richer learning adventure. They're packed with
detailed explanations, cool features, and exercises to boost your skills. Give it a go!

<a href="https://jsmastery.com/course/agentic-engineering-course" target="_blank">
  <img src="public/readme/readme-jsmpro.webp" alt="Project Banner">
</a>