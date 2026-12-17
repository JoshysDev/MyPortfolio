// Vercel serverless function: receives the contact form and emails it to you via Resend.
// Required environment variables (set in Vercel > Project > Settings > Environment Variables):
//   RESEND_API_KEY    your Resend API key
//   CONTACT_TO_EMAIL  (optional) overrides the default inbox: joshuaiglopas2007@gmail.com
// Optional:
//   CONTACT_FROM      verified sender, e.g. "Portfolio <hello@yourdomain.com>"
//                     (defaults to Resend's test sender)

const escapeHtml = (s) =>
    String(s).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));

module.exports = async (req, res) => {
    if (req.method !== "POST") {
        res.setHeader("Allow", "POST");
        return res.status(405).json({ error: "Method not allowed." });
    }

    const body = typeof req.body === "string" ? safeParse(req.body) : req.body || {};
    const { name = "", email = "", phone = "", message = "", website = "" } = body;

    // Honeypot filled in: pretend success so bots move on.
    if (website) return res.status(200).json({ ok: true });

    const clean = {
        name: String(name).trim(),
        email: String(email).trim(),
        phone: String(phone).trim(),
        message: String(message).trim()
    };

    if (clean.name.length < 2 || clean.name.length > 100) return res.status(400).json({ error: "Please enter your name." });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean.email) || clean.email.length > 150) return res.status(400).json({ error: "Please enter a valid email." });
    if (!/^[+()\d][\d\s().-]{5,19}$/.test(clean.phone)) return res.status(400).json({ error: "Please enter a valid contact number." });
    if (clean.message.length < 10 || clean.message.length > 2000) return res.status(400).json({ error: "Please describe your project (10 to 2000 characters)." });

    const apiKey = process.env.RESEND_API_KEY;
    const to = process.env.CONTACT_TO_EMAIL || "joshuaiglopas2007@gmail.com";
    if (!apiKey) {
        console.error("Missing RESEND_API_KEY");
        return res.status(500).json({ error: "The contact form is not configured yet." });
    }

    try {
        const response = await fetch("https://api.resend.com/emails", {
            method: "POST",
            headers: {
                Authorization: `Bearer ${apiKey}`,
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                from: process.env.CONTACT_FROM || "Portfolio <onboarding@resend.dev>",
                to: [to],
                reply_to: clean.email,
                subject: `New project inquiry from ${clean.name}`,
                html: `
                    <h2>New project inquiry</h2>
                    <p><strong>Name:</strong> ${escapeHtml(clean.name)}</p>
                    <p><strong>Email:</strong> ${escapeHtml(clean.email)}</p>
                    <p><strong>Contact number:</strong> ${escapeHtml(clean.phone)}</p>
                    <p><strong>Project description:</strong></p>
                    <p>${escapeHtml(clean.message).replace(/\n/g, "<br>")}</p>`
            })
        });

        if (!response.ok) {
            console.error("Resend error:", response.status, await response.text());
            return res.status(502).json({ error: "Could not send your message. Please try again later." });
        }
        return res.status(200).json({ ok: true });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ error: "Something went wrong. Please try again later." });
    }
};

function safeParse(str) {
    try { return JSON.parse(str); } catch { return {}; }
}
