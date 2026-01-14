FROM node:20-alpine AS build
WORKDIR /app
COPY package*.json ./
#RUN npm ci --omit=dev
RUN npm install

COPY . .
FROM node:20-alpine
WORKDIR /app
COPY --from=build /app ./
ENV NODE_ENV=dev
ENV PORT=5000
EXPOSE 5000
CMD ["npm","start"]




