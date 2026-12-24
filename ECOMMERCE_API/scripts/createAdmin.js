// Creates an admin account, or makes an existing account an admin.
//
//   npm run create-admin -- --email=you@example.com --username=admin --password=YourStrongPass1
//   npm run create-admin -- --email=existing@example.com          (promote an existing user)
//
// The password is only needed when creating a new account.
const config = require("../config");
const mongoose = require("mongoose");
const User = require("../models/User");
const { hashPassword } = require("../utils/password");
const { isEmail, passwordProblem, usernameProblem } = require("../utils/validate");

const arg = (name) => {
    const found = process.argv.find((a) => a.startsWith(`--${name}=`));
    return found ? found.slice(name.length + 3) : undefined;
};

const run = async () => {
    const email = (arg("email") || "").trim().toLowerCase();
    if (!isEmail(email)) throw new Error("Pass a valid --email=");

    await mongoose.connect(config.mongoUrl);
    const existing = await User.findOne({ email });
    if (existing) {
        existing.isAdmin = true;
        await existing.save();
        console.log(`${existing.username} (${email}) is now an admin.`);
        return;
    }

    const username = arg("username");
    const password = arg("password");
    const problem = usernameProblem(username) || passwordProblem(password);
    if (problem) throw new Error(`No user with that email exists, so a new one will be created: ${problem}`);

    await User.create({ email, username: username.trim(), password: await hashPassword(password), isAdmin: true });
    console.log(`Admin ${username} (${email}) created. Log in on the website with these details.`);
};

run()
    .catch((err) => { console.error(err.message); process.exitCode = 1; })
    .finally(() => mongoose.disconnect());
