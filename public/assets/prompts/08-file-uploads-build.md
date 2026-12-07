# 08 | File Uploads: Build it

_Run after setting Cloudinary keys in .env and enabling strict transformations and Fetched URL restriction._

---

Connect Cloudinary using the cloudinary skills and make the product photo upload work. Upload straight from the browser to a private place in the user's folder that our server picks and signs, and when they press Generate, check with Cloudinary that the file really is this user's image before saving the chat with it. Show photos only through signed URLs, and add a script that proves unsigned and other users' requests are refused.
