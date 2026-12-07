// 舊的執行方式還能用：node core_test.js  （測試本體已搬到 tests/core_test.js，全部測試用 bash tests/run-all.sh）
process.argv[2] = process.argv[2] || require('path').join(__dirname, 'index.html');
require('./tests/core_test.js');
