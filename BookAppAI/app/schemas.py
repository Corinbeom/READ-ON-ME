from pydantic import BaseModel, Field, StringConstraints
from typing import Annotated, Optional, List

class KeywordRequest(BaseModel):
    keywords: List[str]
    max_pages_per_term: int = Field(default=5, ge=1, le=5)
    max_new_books: Optional[int] = Field(default=None, ge=1, le=20)

class SingleBookRequest(BaseModel):
    title: str
    contents: Optional[str] = ""
    isbn: str
    authors: Optional[List[str]] = []
    publisher: Optional[str] = ""
    thumbnail: Optional[str] = ""

class AiSearchRequest(BaseModel):
    query: str

class UserBookEntry(BaseModel):
    isbn: str
    status: str  # "COMPLETED" | "READING" | "TO_READ"

class ContentRecommendRequest(BaseModel):
    user_books: List[UserBookEntry]
    limit: int = 10

class ReadingTagsRequest(BaseModel):
    isbns: List[str]
    limit: int = 7


class ReadingKeywordPicksRequest(BaseModel):
    keywords: list[Annotated[str, StringConstraints(
        strip_whitespace=True, min_length=1, max_length=100, pattern=r"^[^\x00-\x1f\x7f-\x9f]+$",
    )]] = Field(min_length=1, max_length=3)


class HomePicksRequest(BaseModel):
    reading: list[str]
    owned: list[str]
    peers: list[str]


class ListBook(BaseModel):
    """One book from the user's own list. Kakao contents are never sent; reviewed editions use reviewed fields."""
    isbn13: Annotated[str, StringConstraints(pattern=r"^97[89]\d{10}$")]
    title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=300)]
    authors: list[Annotated[str, StringConstraints(max_length=100)]] = Field(default_factory=list, max_length=20)


class PickFromListRequest(BaseModel):
    query: Annotated[str, StringConstraints(strip_whitespace=True, max_length=500)]
    books: list[ListBook] = Field(max_length=50)
