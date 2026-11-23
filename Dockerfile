FROM harbor.ga.gov110.cn.local/infra/nginx:1.30-alpine

COPY nginx/default.conf /etc/nginx/conf.d/default.conf
COPY dist /app/license

ENV TZ=Asia/Shanghai
EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
