// A .md file is imported as its text (the "loader" in angular.json).
declare module '*.md' {
  const text: string;
  export default text;
}
