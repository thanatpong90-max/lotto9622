<?php
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');

$source = (string) ($_GET['source'] ?? '');
$allowed = ['lao', 'hanoi'];

if (!in_array($source, $allowed, true)) {
    http_response_code(400);
    echo json_encode(['error' => 'source ไม่ถูกต้อง'], JSON_UNESCAPED_UNICODE);
    exit;
}

function fetchUrl(string $url, string $method = 'GET', ?string $payload = null): string|false
{
    $headers = "User-Agent: Mozilla/5.0 (compatible; LottoStaticTool/1.0)\r\n";
    $headers .= "Accept: text/html,application/json\r\n";

    if ($payload !== null) {
        $headers .= "Content-Type: application/json\r\n";
    }

    $context = stream_context_create([
        'http' => [
            'method' => $method,
            'header' => $headers,
            'content' => $payload ?? '',
            'ignore_errors' => true,
            'timeout' => 20,
        ],
        'ssl' => [
            'verify_peer' => false,
            'verify_peer_name' => false,
        ],
    ]);

    return @file_get_contents($url, false, $context);
}

if ($source === 'lao') {
    $query = <<<'GRAPHQL'
query laoLottoes($first: Int, $after: String) {
  laoLottoes(first: $first, after: $after) {
    edges {
      node {
        dateSlug
        prizeResult {
          last4Prize
        }
      }
    }
  }
}
GRAPHQL;

    $payload = json_encode([
        'operationName' => 'laoLottoes',
        'query' => $query,
        'variables' => ['first' => 100, 'after' => null],
    ], JSON_UNESCAPED_UNICODE);

    $response = fetchUrl('https://graph.sanook.com/', 'POST', $payload);
    $data = $response === false ? null : json_decode($response, true);
    $edges = $data['data']['laoLottoes']['edges'] ?? null;

    if (!is_array($edges)) {
        http_response_code(502);
        echo json_encode([
            'error' => 'ดึงข้อมูลหวยลาวสดไม่สำเร็จ',
            'details' => $data['errors'][0]['message'] ?? '',
        ], JSON_UNESCAPED_UNICODE);
        exit;
    }

    $records = [];
    foreach ($edges as $edge) {
        $slug = (string) ($edge['node']['dateSlug'] ?? '');
        $number = (string) ($edge['node']['prizeResult']['last4Prize'] ?? '');

        if (
            !preg_match('/^(?<day>\d{2})(?<month>\d{2})(?<year>\d{4})$/', $slug, $match)
            || !preg_match('/^\d{4}$/', $number)
        ) {
            continue;
        }

        $records[] = [
            'date' => sprintf(
                '%04d-%02d-%02d',
                (int) $match['year'] - 543,
                (int) $match['month'],
                (int) $match['day']
            ),
            'number' => $number,
        ];
    }

    echo json_encode([
        'source' => 'https://graph.sanook.com/',
        'fetchedAt' => gmdate('c'),
        'count' => count($records),
        'records' => $records,
    ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

$records = [];
for ($page = 1; $page <= 4; $page += 1) {
    $url = 'https://exphuay.com/backward/minhngoc?page=' . $page;
    $html = fetchUrl($url);
    if ($html === false) continue;

    preg_match_all(
        '/href="\/result\/minhngoc\?date=(\d{4}-\d{2}-\d{2})".{0,3500}?>(\d{3})<\/span>.*?>?(\d{2})<\/span>/s',
        $html,
        $matches,
        PREG_SET_ORDER
    );

    foreach ($matches as $match) {
        $records[] = [
            'date' => $match[1],
            'top' => $match[2],
            'bottom' => $match[3],
        ];
    }
}

if (!$records) {
    http_response_code(502);
    echo json_encode([
        'error' => 'ดึงข้อมูลหวยฮานอยสดไม่สำเร็จ',
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

echo json_encode([
    'source' => 'https://exphuay.com/backward/minhngoc',
    'fetchedAt' => gmdate('c'),
    'count' => count($records),
    'records' => $records,
], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
