# منظومة المقسمات — هاتف ليبيا (HLC-Dividers)

منظومة إدارة المقسمات والمعدات لشركة هاتف ليبيا، مبنية باستخدام TypeScript وFastify وPostgreSQL وDocker.

## التشغيل السريع (التطوير)
```bash
cp .env.example .env
docker compose -f docker-compose.dev.yml up --build -d
```
ثم افتح المتصفح على `http://localhost:8080`. عند التشغيل لأول مرة بدون وجود مدير، ستظهر صفحة **إنشاء حساب المدير الأول** تلقائياً.
