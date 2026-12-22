<?php
/**
 * MachXel Technologies: contact form handler
 * ------------------------------------------------------------------
 * Receives the form on the contact page, validates it and emails it to the
 * recipients below, then sends the visitor a short confirmation.
 * Visitors only ever see 'public_email'; the inbox address stays private.
 *
 * Sending: SMTP through your mailbox (most reliable), with PHP mail() as
 * a fallback. No libraries required.
 *
 * SMTP settings for common providers:
 *   cPanel / hosting email : host mail.yourdomain.com, port 465, secure 'ssl'
 *   Google Workspace       : host smtp.gmail.com,      port 587, secure 'tls' (use an App password)
 *   Microsoft 365          : host smtp.office365.com,  port 587, secure 'tls'
 *   Zoho Mail              : host smtp.zoho.com,       port 465, secure 'ssl'
 *
 * Keep the SMTP password OUT of this file. Put the settings you want to
 * change in a file that returns an array with the same keys, ideally one
 * level above the public web folder:
 *     /home/<account>/machxel-mail-config.php
 * or, if that is not possible, in php/mail-config.php (blocked from the web
 * by php/.htaccess).
 */

declare(strict_types=1);

ini_set('display_errors', '0');   // never show PHP errors to visitors
ini_set('log_errors', '1');

/* ==================================================================
   Configuration
   ================================================================== */

$CONFIG = [
    'recipients'        => ['drwasimahmadkhan@gmail.com'],   // where enquiries are delivered (not shown to visitors)
    'public_email'      => 'info@machxel.com',             // address shown to visitors
    'recipient_name'    => 'MachXel Technologies',
    'from_email'        => 'info@machxel.com',          // must be an address on your domain
    'from_name'         => 'MachXel Technologies Website',
    'site_name'         => 'MachXel Technologies',

    'send_autoreply'    => true,                        // short confirmation to the visitor

    // Abuse limits
    'session_wait'      => 30,                          // seconds between messages per browser
    'ip_limit_count'    => 5,                           // messages per IP address …
    'ip_limit_window'   => 900,                         // … per 15 minutes
    'max_request_bytes' => 20000,

    // SMTP (recommended)
    'smtp_enabled'      => false,
    'smtp_host'         => 'mail.machxel.com',
    'smtp_port'         => 465,
    'smtp_secure'       => 'ssl',                       // 'ssl' (465), 'tls' (587) or ''
    'smtp_user'         => 'info@machxel.com',
    'smtp_pass'         => '',
    'smtp_timeout'      => 15,

    'use_mail_fallback' => true,                        // try PHP mail() if SMTP is off or fails
    'debug_log'         => false,                       // log the SMTP conversation (passwords hidden)
];

foreach ([dirname(__DIR__, 2) . '/machxel-mail-config.php', __DIR__ . '/mail-config.php'] as $file) {
    if (@is_file($file)) {
        $override = require $file;
        if (is_array($override)) {
            $CONFIG = array_merge($CONFIG, $override);
        }
        break;
    }
}

const MESSAGE_SENT = 'Thank you! Your message has been sent. We will reply within one business day.';
const CHECK_FIELDS = 'Please check the highlighted fields and try again.';
const TOO_FAST     = 'You are sending messages too quickly. Please wait a few minutes and try again.';

/* ==================================================================
   Helpers
   ================================================================== */

function is_https(): bool
{
    return (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
        || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https');
}

function wants_json(): bool
{
    return strtolower((string)($_SERVER['HTTP_X_REQUESTED_WITH'] ?? '')) === 'xmlhttprequest'
        || strpos((string)($_SERVER['HTTP_ACCEPT'] ?? ''), 'application/json') !== false;
}

/**
 * Ends the request. JavaScript submissions get JSON; plain form posts are
 * redirected back to the contact page with a fixed code (never free text).
 */
function respond(bool $success, string $message, int $status = 200, string $code = 'send', array $fields = []): void
{
    if (!wants_json()) {
        header('Content-Type: text/html; charset=UTF-8');
        header('Location: ../contact?' . ($success ? 'sent=1' : 'error=' . $code));
        exit;
    }
    http_response_code($status);
    $out = ['success' => $success, 'message' => $message];
    if (!$success) {
        $out['code'] = $code;
    }
    if ($fields) {
        $out['fields'] = $fields;
    }
    echo json_encode($out, JSON_UNESCAPED_UNICODE);
    exit;
}

function invalid(array $fields): void
{
    respond(false, CHECK_FIELDS, 422, 'validation', $fields);
}

/** Single-line field: no tags, no control characters (blocks email header injection). */
function clean_line(string $value, int $max): string
{
    $value = strip_tags($value);
    $value = preg_replace('/[\r\n\t\x00-\x1F\x7F]+/u', ' ', $value);
    $value = trim(preg_replace('/\s{2,}/u', ' ', $value));
    return mb_substr($value, 0, $max);
}

/** True when the browser reports a different website as the origin of the request. */
function is_cross_site(): bool
{
    $from = (string)($_SERVER['HTTP_ORIGIN'] ?? ($_SERVER['HTTP_REFERER'] ?? ''));
    if ($from === '' || $from === 'null') {
        return false;
    }
    $host = strtolower(preg_replace('/:\d+$/', '', (string)($_SERVER['HTTP_HOST'] ?? '')));
    $fromHost = strtolower((string)parse_url($from, PHP_URL_HOST));
    return $fromHost === '' || $fromHost !== $host;
}

/** Per-IP limit kept in the server's temp folder, so clearing cookies does not reset it. */
function ip_rate_limited(int $limit, int $window): bool
{
    $ip   = (string)($_SERVER['REMOTE_ADDR'] ?? 'unknown');
    $file = rtrim(sys_get_temp_dir(), DIRECTORY_SEPARATOR) . DIRECTORY_SEPARATOR . 'mx_contact_' . hash('sha256', $ip) . '.json';
    $fp   = @fopen($file, 'c+');
    if (!$fp) {
        return false;   // fail open rather than block real visitors
    }
    flock($fp, LOCK_EX);
    $now  = time();
    $hits = json_decode(stream_get_contents($fp) ?: '[]', true);
    $hits = array_values(array_filter(is_array($hits) ? $hits : [], fn($t) => is_int($t) && $t > $now - $window));
    $limited = count($hits) >= $limit;
    if (!$limited) {
        $hits[] = $now;
    }
    ftruncate($fp, 0);
    rewind($fp);
    fwrite($fp, json_encode($hits));
    flock($fp, LOCK_UN);
    fclose($fp);
    return $limited;
}

function esc(string $s): string
{
    return htmlspecialchars($s, ENT_QUOTES, 'UTF-8');
}

/** Shared HTML email layout: coloured header + white card. */
function email_layout(string $headingHtml, string $contentHtml): string
{
    return <<<HTML
<!DOCTYPE html>
<html><body style="margin:0;padding:0;background:#f4f2ee;font-family:Segoe UI,Arial,sans-serif;color:#121216;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:32px 16px;">
    <tr><td align="center">
      <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e7e3dd;">
        <tr><td style="background:linear-gradient(120deg,#E0216B,#EA5A2E);background-color:#E0216B;padding:28px 32px;color:#fff;">{$headingHtml}</td></tr>
        <tr><td style="padding:28px 32px;font-size:15px;line-height:1.7;">{$contentHtml}</td></tr>
      </table>
    </td></tr>
  </table>
</body></html>
HTML;
}

/* ------------------------------------------------------------------
   Mail transport
   ------------------------------------------------------------------ */

function encode_header(string $s): string
{
    return preg_match('/[^\x20-\x7E]/', $s) ? '=?UTF-8?B?' . base64_encode($s) . '?=' : $s;
}

function address(string $email, string $name = ''): string
{
    $name = trim(str_replace(['"', "\r", "\n"], '', $name));
    return $name === '' ? "<{$email}>" : encode_header('"' . $name . '"') . " <{$email}>";
}

/** Multipart (plain text + HTML) message. Returns [headers, body]. */
function build_message(array $cfg, array $to, string $subject, string $text, string $html, string $replyTo): array
{
    $boundary = 'mx-' . bin2hex(random_bytes(12));
    $domain   = substr((string)strrchr($cfg['from_email'], '@'), 1) ?: 'localhost';
    $headers  = [
        'Date'         => date('r'),
        'From'         => address($cfg['from_email'], $cfg['from_name']),
        'To'           => implode(', ', array_map(fn($t) => address($t[0], $t[1]), $to)),
        'Subject'      => encode_header($subject),
        'Message-ID'   => '<' . bin2hex(random_bytes(10)) . '@' . $domain . '>',
        'MIME-Version' => '1.0',
        'Content-Type' => "multipart/alternative; boundary=\"{$boundary}\"",
        'Reply-To'     => $replyTo,
    ];
    $part = fn(string $type, string $content) => "--{$boundary}\r\nContent-Type: {$type}; charset=UTF-8\r\n"
        . "Content-Transfer-Encoding: base64\r\n\r\n" . chunk_split(base64_encode($content), 76, "\r\n");
    $body = "This is a multi-part message in MIME format.\r\n\r\n"
        . $part('text/plain', $text) . $part('text/html', $html) . "--{$boundary}--\r\n";
    return [$headers, $body];
}

/** Minimal SMTP client (SSL / STARTTLS, AUTH LOGIN or PLAIN). */
function smtp_send(array $cfg, array $to, array $headers, string $body, ?string &$err): bool
{
    $log    = fn(string $line) => empty($cfg['debug_log']) ? null : error_log('[MachXel SMTP] ' . $line);
    $secure = strtolower((string)$cfg['smtp_secure']);
    $remote = ($secure === 'ssl' ? 'ssl://' : 'tcp://') . $cfg['smtp_host'] . ':' . (int)$cfg['smtp_port'];
    $ctx    = stream_context_create(['ssl' => [
        'verify_peer' => true, 'verify_peer_name' => true, 'SNI_enabled' => true, 'peer_name' => $cfg['smtp_host'],
    ]]);
    $fp = @stream_socket_client($remote, $errno, $errstr, (int)$cfg['smtp_timeout'], STREAM_CLIENT_CONNECT, $ctx);
    if (!$fp) {
        $err = "Connect failed: {$errstr} ({$errno})";
        return false;
    }
    stream_set_timeout($fp, (int)$cfg['smtp_timeout']);

    $read = function () use ($fp, $log): array {
        $data = '';
        while (($line = fgets($fp, 1024)) !== false) {
            $data .= $line;
            if (strlen($line) < 4 || $line[3] === ' ') {
                break;   // last line of a (multi-line) reply
            }
        }
        $log('S: ' . trim($data));
        return [(int)substr($data, 0, 3), $data];
    };
    $cmd = function (string $c, array $ok, bool $secret = false) use ($fp, $read, $log, &$err): bool {
        fwrite($fp, $c . "\r\n");
        $log('C: ' . ($secret ? '********' : $c));
        [$code, $data] = $read();
        if (!in_array($code, $ok, true)) {
            $err = trim($data) ?: "No reply to: {$c}";
            return false;
        }
        return true;
    };
    $fail = function () use ($fp): bool {
        @fwrite($fp, "QUIT\r\n");
        @fclose($fp);
        return false;
    };

    [$code, $greeting] = $read();
    if ($code !== 220) {
        $err = 'Bad greeting: ' . trim($greeting);
        return $fail();
    }
    $hello = 'EHLO ' . (gethostname() ?: 'localhost');
    if (!$cmd($hello, [250])) {
        return $fail();
    }
    if ($secure === 'tls') {
        $method = STREAM_CRYPTO_METHOD_TLS_CLIENT | STREAM_CRYPTO_METHOD_TLSv1_2_CLIENT
            | (defined('STREAM_CRYPTO_METHOD_TLSv1_3_CLIENT') ? STREAM_CRYPTO_METHOD_TLSv1_3_CLIENT : 0);
        if (!$cmd('STARTTLS', [220]) || !@stream_socket_enable_crypto($fp, true, $method) || !$cmd($hello, [250])) {
            $err = $err ?: 'STARTTLS negotiation failed';
            return $fail();
        }
    }
    if ((string)$cfg['smtp_user'] !== '') {
        $loggedIn = $cmd('AUTH LOGIN', [334])
            ? $cmd(base64_encode($cfg['smtp_user']), [334], true) && $cmd(base64_encode($cfg['smtp_pass']), [235], true)
            : $cmd('AUTH PLAIN ' . base64_encode("\0" . $cfg['smtp_user'] . "\0" . $cfg['smtp_pass']), [235], true);
        if (!$loggedIn) {
            return $fail();
        }
    }

    $envelopeFrom = filter_var($cfg['smtp_user'], FILTER_VALIDATE_EMAIL) ? $cfg['smtp_user'] : $cfg['from_email'];
    if (!$cmd("MAIL FROM:<{$envelopeFrom}>", [250])) {
        return $fail();
    }
    $accepted = 0;
    foreach ($to as [$rcpt]) {
        $accepted += $cmd("RCPT TO:<{$rcpt}>", [250, 251]) ? 1 : 0;
    }
    if ($accepted === 0 || !$cmd('DATA', [354])) {
        return $fail();
    }

    $raw = '';
    foreach ($headers as $k => $v) {
        $raw .= "{$k}: {$v}\r\n";
    }
    $raw = preg_replace('/(?<!\r)\n/', "\r\n", $raw . "\r\n" . $body);
    $raw = preg_replace('/^\./m', '..', $raw);   // dot-stuffing
    fwrite($fp, $raw . "\r\n.\r\n");
    [$code, $data] = $read();
    if ($code !== 250) {
        $err = 'Message rejected: ' . trim($data);
        return $fail();
    }
    $cmd('QUIT', [221]);
    fclose($fp);
    return true;
}

/** PHP mail() fallback, one call per recipient. */
function mail_send(array $cfg, array $to, array $headers, string $body): bool
{
    $subject = $headers['Subject'];
    unset($headers['Subject'], $headers['To']);
    $head = '';
    foreach ($headers as $k => $v) {
        $head .= "{$k}: {$v}\r\n";
    }
    $head = rtrim($head);
    $sentAny = false;
    foreach ($to as [$email, $name]) {
        $rcpt = address($email, $name);
        // some hosts reject the -f envelope flag, so retry without it
        $sent = @mail($rcpt, $subject, $body, $head, '-f' . $cfg['from_email']) || @mail($rcpt, $subject, $body, $head);
        $sentAny = $sentAny || $sent;
    }
    return $sentAny;
}

/** SMTP first (if enabled), then mail(). Returns true when the message was handed over. */
function deliver(array $cfg, array $to, string $subject, string $text, string $html, string $replyTo): bool
{
    [$headers, $body] = build_message($cfg, $to, $subject, $text, $html, $replyTo);
    if (!empty($cfg['smtp_enabled'])) {
        $err = null;
        if (smtp_send($cfg, $to, $headers, $body, $err)) {
            return true;
        }
        error_log('[MachXel contact] SMTP failed: ' . $err);
    }
    if (!empty($cfg['use_mail_fallback']) && function_exists('mail')) {
        if (mail_send($cfg, $to, $headers, $body)) {
            return true;
        }
        error_log('[MachXel contact] mail() failed');
    }
    return false;
}

/* ==================================================================
   Response headers & session
   ================================================================== */

header('Content-Type: application/json; charset=UTF-8');
header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: DENY');
header("Content-Security-Policy: default-src 'none'; frame-ancestors 'none'");
header('Referrer-Policy: strict-origin-when-cross-origin');
header('Cache-Control: no-store');
header_remove('X-Powered-By');
if (is_https()) {
    header('Strict-Transport-Security: max-age=31536000; includeSubDomains');
}
// No Access-Control-Allow-Origin header on purpose: other websites cannot read the responses.

session_name('mx_contact');
session_set_cookie_params(['lifetime' => 0, 'path' => '/', 'secure' => is_https(), 'httponly' => true, 'samesite' => 'Strict']);
ini_set('session.use_strict_mode', '1');
ini_set('session.use_only_cookies', '1');
@session_start();

/* ==================================================================
   Request checks
   ================================================================== */

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
    header('Allow: POST');
    respond(false, 'Invalid request method.', 405);
}
if ((int)($_SERVER['CONTENT_LENGTH'] ?? 0) > (int)$CONFIG['max_request_bytes']) {
    respond(false, 'Your message is too long.', 413, 'validation');
}
$contentType = strtolower((string)($_SERVER['CONTENT_TYPE'] ?? ''));
if (strpos($contentType, 'multipart/form-data') !== 0 && strpos($contentType, 'application/x-www-form-urlencoded') !== 0) {
    respond(false, 'Unsupported request.', 415);
}
if (is_cross_site()) {
    respond(false, 'This form can only be sent from our website.', 403);
}
if (!empty($_POST['website'])) {
    respond(true, MESSAGE_SENT);   // honeypot filled by a bot: pretend success, send nothing
}
if (isset($_SESSION['last_contact']) && time() - (int)$_SESSION['last_contact'] < (int)$CONFIG['session_wait']) {
    respond(false, TOO_FAST, 429, 'rate');
}

foreach (['name', 'email', 'message'] as $field) {
    if (isset($_POST[$field]) && !is_string($_POST[$field])) {
        invalid([$field]);   // blocks name[]=… style tricks
    }
}
$name    = clean_line((string)($_POST['name'] ?? ''), 120);
$email   = clean_line((string)($_POST['email'] ?? ''), 200);
$message = mb_substr(str_replace(["\r\n", "\r"], "\n", trim(strip_tags((string)($_POST['message'] ?? '')))), 0, 5000);

$errors = [];
if (mb_strlen($name) < 2) {
    $errors[] = 'name';
}
if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
    $errors[] = 'email';
}
if (mb_strlen($message) < 10) {
    $errors[] = 'message';
}
if ($errors) {
    invalid($errors);
}

if (ip_rate_limited((int)$CONFIG['ip_limit_count'], (int)$CONFIG['ip_limit_window'])) {
    error_log('[MachXel contact] rate limit hit from ' . ($_SERVER['REMOTE_ADDR'] ?? '?'));
    respond(false, TOO_FAST, 429, 'rate');
}

/* ==================================================================
   Send the enquiry, then the confirmation
   ================================================================== */

$site      = $CONFIG['site_name'];
$teamEmail = $CONFIG['public_email'];
$sentAt    = date('D, d M Y H:i:s T');
$ip        = (string)($_SERVER['REMOTE_ADDR'] ?? 'unknown');

$enquiryHtml = email_layout(
    '<div style="font-size:12px;letter-spacing:.14em;text-transform:uppercase;opacity:.85;">New message</div>'
    . '<div style="font-size:22px;font-weight:700;margin-top:6px;">' . esc($name) . ' wants to start a project</div>',
    '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="font-size:14px;line-height:1.6;">'
    . '<tr><td style="padding:8px 0;color:#6b6b73;width:140px;">Name</td><td style="padding:8px 0;font-weight:600;">' . esc($name) . '</td></tr>'
    . '<tr><td style="padding:8px 0;color:#6b6b73;">Email</td><td style="padding:8px 0;"><a href="mailto:' . esc($email) . '" style="color:#E0216B;">' . esc($email) . '</a></td></tr>'
    . '</table>'
    . '<div style="margin-top:20px;padding:18px 20px;background:#faf8f5;border-radius:12px;border:1px solid #e7e3dd;">' . nl2br(esc($message)) . '</div>'
    . '<p style="margin:24px 0 0;font-size:12px;color:#9a9aa1;">Submitted ' . esc($sentAt) . ' · IP ' . esc($ip) . ' · Reply to this email to answer ' . esc($name) . ' directly.</p>'
);
$enquiryText = "New enquiry: {$site}\n\nName:  {$name}\nEmail: {$email}\n\nMessage:\n{$message}\n\nSubmitted {$sentAt} · IP {$ip}\n";

$recipients = array_map(fn($r) => [$r, $CONFIG['recipient_name']], (array)$CONFIG['recipients']);
if (!deliver($CONFIG, $recipients, "[{$site}] New project enquiry from {$name}", $enquiryText, $enquiryHtml, address($email, $name))) {
    respond(false, "Sorry, we could not send your message right now. Please email us directly at {$teamEmail}.", 500, 'send');
}

if (!empty($CONFIG['send_autoreply'])) {
    // Contains no text typed by the visitor, so the form cannot be used to send
    // someone else an email with arbitrary content.
    $replyHtml = email_layout(
        '<div style="font-size:22px;font-weight:700;">We\'ve received your message.</div>',
        '<p style="margin:0 0 16px;">Thank you for reaching out to <strong>' . esc($site) . '</strong>. A senior member of our team will reply within one business day.</p>'
        . '<p style="margin:0 0 16px;color:#6b6b73;font-size:13px;">If you did not send this message, you can ignore this email.</p>'
        . '<p style="margin:0;">Kind regards,<br><strong>The ' . esc($site) . ' team</strong></p>'
    );
    $replyText = "Hello,\n\nThank you for reaching out to {$site}. We have received your message and a senior member of our team will reply within one business day.\n\n"
        . "If you did not send this message, you can ignore this email.\n\nKind regards,\nThe {$site} team\n";
    deliver($CONFIG, [[$email, '']], "Thanks for contacting {$site}", $replyText, $replyHtml, address($teamEmail, $CONFIG['recipient_name']));
}

$_SESSION['last_contact'] = time();
respond(true, MESSAGE_SENT);
